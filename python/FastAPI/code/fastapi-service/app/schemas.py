from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

USERNAME_PATTERN = r'^[A-Za-z0-9_]{3,50}$'
EMAIL_PATTERN = r'^[^@\s]+@[^@\s]+\.[^@\s]+$'


class UserCreate(BaseModel):
    username: str = Field(pattern=USERNAME_PATTERN, examples=['well'])
    email: str = Field(pattern=EMAIL_PATTERN, max_length=120, examples=['well@example.com'])
    password: str = Field(min_length=8, max_length=64)


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    email: str
    created_at: datetime


class UserUpdate(BaseModel):
    username: str | None = Field(default=None, pattern=USERNAME_PATTERN)
    email: str | None = Field(default=None, pattern=EMAIL_PATTERN, max_length=120)
    password: str | None = Field(default=None, min_length=8, max_length=64)


class UserList(BaseModel):
    total: int
    source: Literal['db', 'cache']
    items: list[UserRead]


class LoginRequest(BaseModel):
    username: str
    password: str


class Token(BaseModel):
    access_token: str
    token_type: str = 'bearer'
