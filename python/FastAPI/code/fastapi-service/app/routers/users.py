import json
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import func, select

from ..cache import Cache
from ..config import settings
from ..deps import CacheDep, CurrentUser, SessionDep
from ..models import User
from ..schemas import UserCreate, UserList, UserRead, UserUpdate
from ..security import hash_password

router = APIRouter(prefix='/users', tags=['users'])

CACHE_KEY = 'users:list'


def invalidate(cache: Cache) -> None:
    cache.delete(CACHE_KEY)


@router.get('/me', response_model=UserRead)
def read_me(current_user: CurrentUser) -> User:
    return current_user


@router.get('', response_model=UserList)
def list_users(
    session: SessionDep,
    cache: CacheDep,
    limit: Annotated[int, Query(ge=1, le=100, description='最多返回多少条')] = 20,
) -> UserList:
    cached = cache.get(CACHE_KEY)
    if cached is not None:
        payload = json.loads(cached)
        return UserList(total=payload['total'], source='cache', items=payload['items'][:limit])

    total = session.scalar(select(func.count()).select_from(User)) or 0
    users = session.scalars(select(User).order_by(User.id).limit(limit)).all()
    result = UserList(total=total, source='db', items=[UserRead.model_validate(user) for user in users])
    cache.set(CACHE_KEY, result.model_dump_json(), ttl=settings.cache_ttl)
    return result


@router.post('', response_model=UserRead, status_code=status.HTTP_201_CREATED)
def create_user(payload: UserCreate, session: SessionDep, cache: CacheDep) -> User:
    taken = session.scalar(
        select(User).where((User.username == payload.username) | (User.email == payload.email))
    )
    if taken is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail='用户名或邮箱已被占用')

    user = User(
        username=payload.username,
        email=payload.email,
        password_hash=hash_password(payload.password),
    )
    session.add(user)
    session.commit()
    session.refresh(user)
    invalidate(cache)
    return user


@router.get('/{user_id}', response_model=UserRead)
def read_user(user_id: int, session: SessionDep) -> User:
    user = session.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='用户不存在')
    return user


@router.patch('/{user_id}', response_model=UserRead)
def update_user(user_id: int, payload: UserUpdate, session: SessionDep, cache: CacheDep) -> User:
    user = session.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='用户不存在')

    changes = payload.model_dump(exclude_none=True)
    password = changes.pop('password', None)
    for field, value in changes.items():
        setattr(user, field, value)
    if password is not None:
        user.password_hash = hash_password(password)
    session.commit()
    session.refresh(user)
    invalidate(cache)
    return user


@router.delete('/{user_id}', status_code=status.HTTP_204_NO_CONTENT)
def delete_user(user_id: int, session: SessionDep, cache: CacheDep) -> None:
    user = session.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='用户不存在')
    session.delete(user)
    session.commit()
    invalidate(cache)
