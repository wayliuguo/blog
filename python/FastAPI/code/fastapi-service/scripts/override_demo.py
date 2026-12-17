from datetime import datetime

from fastapi.testclient import TestClient

from app.deps import get_current_user
from app.main import app
from app.models import User


def fake_current_user() -> User:
    return User(
        id=1,
        username='well',
        email='well@example.com',
        password_hash='not-used',
        created_at=datetime(2024, 1, 1),
    )


def main() -> None:
    with TestClient(app) as client:
        print('覆盖前 GET /users/me:', client.get('/users/me').status_code)
        app.dependency_overrides[get_current_user] = fake_current_user
        print('覆盖后 GET /users/me:', client.get('/users/me').status_code, client.get('/users/me').json())
        app.dependency_overrides.clear()
        print('清理后 GET /users/me:', client.get('/users/me').status_code)


if __name__ == '__main__':
    main()
