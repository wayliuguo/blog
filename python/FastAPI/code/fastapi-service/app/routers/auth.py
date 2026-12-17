from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..deps import SessionDep
from ..models import User
from ..schemas import LoginRequest, Token
from ..security import create_access_token, verify_password

router = APIRouter(prefix='/auth', tags=['auth'])


def authenticate(session: Session, username: str, password: str) -> User:
    user = session.scalar(select(User).where(User.username == username))
    if user is None or not verify_password(password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail='用户名或密码错误',
            headers={'WWW-Authenticate': 'Bearer'},
        )
    return user


def issue_token(user: User) -> Token:
    return Token(access_token=create_access_token(str(user.id)))


@router.post('/login', response_model=Token)
def login(form: Annotated[OAuth2PasswordRequestForm, Depends()], session: SessionDep) -> Token:
    return issue_token(authenticate(session, form.username, form.password))


@router.post('/login/json', response_model=Token)
def login_json(payload: LoginRequest, session: SessionDep) -> Token:
    return issue_token(authenticate(session, payload.username, payload.password))
