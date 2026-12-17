import time

from .config import settings


class MemoryCache:
    """进程内兜底实现，只在没有 REDIS_URL 时启用。"""

    backend = 'memory'

    def __init__(self) -> None:
        self._data: dict[str, tuple[float, str]] = {}

    def get(self, key: str) -> str | None:
        item = self._data.get(key)
        if item is None:
            return None
        expire_at, value = item
        if expire_at <= time.monotonic():
            self._data.pop(key, None)
            return None
        return value

    def set(self, key: str, value: str, ttl: int) -> None:
        self._data[key] = (time.monotonic() + ttl, value)

    def delete(self, key: str) -> None:
        self._data.pop(key, None)


class RedisCache:
    backend = 'redis'

    def __init__(self, url: str) -> None:
        from redis import Redis

        self._client = Redis.from_url(url, decode_responses=True)

    def get(self, key: str) -> str | None:
        return self._client.get(key)

    def set(self, key: str, value: str, ttl: int) -> None:
        self._client.set(key, value, ex=ttl)

    def delete(self, key: str) -> None:
        self._client.delete(key)


Cache = MemoryCache | RedisCache

_cache: Cache | None = None


def get_cache() -> Cache:
    global _cache
    if _cache is None:
        _cache = RedisCache(settings.redis_url) if settings.redis_url else MemoryCache()
    return _cache
