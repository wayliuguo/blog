from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file='.env', env_file_encoding='utf-8', extra='ignore')

    app_name: str = 'blog-fastapi-service'
    database_url: str = 'sqlite:///./app.db'
    redis_url: str = ''
    jwt_secret: str = 'dev-only-secret-please-change-in-env'
    jwt_algorithm: str = 'HS256'
    jwt_expire_minutes: int = 60
    cache_ttl: int = 60

    @property
    def cache_backend(self) -> str:
        return 'redis' if self.redis_url else 'memory'


settings = Settings()
