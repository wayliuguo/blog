# Redis

在这个服务里 Redis 不是「必须装的组件」，而是缓存协议的一个实现：路由只认 `get/set/delete` 三个方法，底下是 Redis 还是进程内字典，由 `REDIS_URL` 一个环境变量决定。把这条抽象线看清楚，接入与分工就都不玄了。

## 启动

工程在 `python/FastAPI/code/fastapi-service/`，进目录起服务：

```bash
cd "code/fastapi-service"
uv sync
uv run uvicorn app.main:app --reload
```

本篇代码全部出自 `app/cache.py` 与 `app/routers/users.py`；`REDIS_URL` 留空也能跑——回落进程内字典，接口行为一致，只是缓存不跨进程。

## Redis 客户端是怎么接进应用的？

接入就是「把 redis-py 的客户端包进自己的一组方法」：

> 摘自 `../code/fastapi-service/app/cache.py`

```python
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
```

三个细节值得停一下。`from_url` 是惰性建连：构造时不开连接，第一条命令才拨号，所以「填上 `REDIS_URL` 但 Redis 没启动」不会在导入阶段炸，而是在第一次 `get` 时抛连接错误。`decode_responses=True` 让返回值是 `str` 而不是 `bytes`——列表缓存里 `json.loads(cached)` 能直接吃字符串，不用先 `decode`。`set` 的 `ex=ttl` 对应 Redis 的 `SET key value EX ttl`，写值和定过期是同一条原子命令，不存在「先写值再补 TTL」的窗口。

## 连接是谁持有、什么时机建立？

选择逻辑只有五行：第一次调用时定实现，结果缓存在模块级变量里，之后所有请求复用同一个实例。

> 摘自 `../code/fastapi-service/app/cache.py`

```python
Cache = MemoryCache | RedisCache

_cache: Cache | None = None


def get_cache() -> Cache:
    global _cache
    if _cache is None:
        _cache = RedisCache(settings.redis_url) if settings.redis_url else MemoryCache()
    return _cache
```

`REDIS_URL` 非空就构造 `RedisCache`，留空就构造 `MemoryCache`——`settings.redis_url` 的默认值是空字符串，这正是「零外部依赖也能跑」的落点。实例是进程一份：redis-py 自己维护连接池，同一实例的多线程请求从池里借连接，应用层不需要再包一层单例。实测输出（`uv run python -c "import time; from app.cache import MemoryCache, get_cache; c = MemoryCache(); c.set('users:list', 'total=1', ttl=60); print('set/get ->', c.backend, c.get('users:list')); c.delete('users:list'); print('delete/get ->', c.get('users:list')); c.set('k', 'v', ttl=1); time.sleep(1.1); print('过期后 get ->', c.get('k')); print('默认实例 ->', get_cache().backend, type(get_cache()).__name__)"; $env:REDIS_URL='redis://127.0.0.1:6379/0'; uv run python -c "from app.cache import get_cache; c = get_cache(); print('REDIS_URL 非空 ->', c.backend, type(c).__name__)"`）：

```
set/get -> memory total=1
delete/get -> None
过期后 get -> None
默认实例 -> memory MemoryCache
REDIS_URL 非空 -> redis RedisCache
```

前三行是 `MemoryCache` 的读写与过期行为（下一节展开），后两行是选择逻辑：默认环境选 `MemoryCache`，填上 `REDIS_URL` 同一份代码就选 `RedisCache`——注意构造客户端不需要 Redis 真的在跑，连接要等第一条命令才建立。

## 路由里怎么用它？

路由不 import redis，也不问「底下是谁」，只声明 `CacheDep` 依赖然后调三个方法：

> 摘自 `../code/fastapi-service/app/routers/users.py`

```python
    cached = cache.get(CACHE_KEY)
    if cached is not None:
        payload = json.loads(cached)
        return UserList(total=payload['total'], source='cache', items=payload['items'][:limit])

    total = session.scalar(select(func.count()).select_from(User)) or 0
    users = session.scalars(select(User).order_by(User.id).limit(limit)).all()
    result = UserList(total=total, source='db', items=[UserRead.model_validate(user) for user in users])
    cache.set(CACHE_KEY, result.model_dump_json(), ttl=settings.cache_ttl)
    return result
```

先查、未命中读库、把整份结果以 JSON 字符串写回缓存——缓存里只有字符串，复杂对象靠序列化进出，这也是两个实现能共用同一协议的原因。`source` 字段是观测口：这次数据来自库还是缓存，响应里直接写明。实测输出（`GET /users?limit=1`）：

```
GET /users?limit=1 -> 200
{
  "total": 2,
  "source": "db",
  "items": [
    {"id": 1, "username": "well", "email": "well@example.com", "created_at": "2026-12-12T14:34:12"}
  ]
}
```

`total` 是总数、`items` 才受 `limit` 影响，所以缓存里存整份列表、切片放在返回前做——`limit` 不进缓存键，命中率才保得住。

## `REDIS_URL` 留空时跑的是什么？

`MemoryCache`，一个带过期时间戳的字典，方法签名与 `RedisCache` 完全一致：

> 摘自 `../code/fastapi-service/app/cache.py`

```python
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
```

过期时间用 `time.monotonic()` 算，避免系统时间被改动导致 TTL 错乱；读到过期就顺手删掉，等于惰性过期，与 Redis 服务端到点自动淘汰殊途同归。上一节输出里的前三行就是它的实测：`set` 之后 `get` 有值，`delete` 之后是 `None`，过期之后也是 `None`。兜底不是为了性能，是为了「不装 Redis 也能演示缓存命中」；上线填上 `REDIS_URL`，进程内字典自动退场。反过来说，多 worker 部署时每个进程各有一份字典，写操作只失效本进程那份，要一致就必须外置 Redis——这是部署篇的话题。

## Redis 和 MySQL 怎么分工？

两者都在场时，边界按「数据丢了疼不疼」划：

| 关注点 | MySQL | Redis |
| --- | --- | --- |
| 角色 | 事实数据，唯一源头 | 热点副本，加速层 |
| 写入 | 事务、唯一约束兜底 | 尽力而为，丢了可重建 |
| 生命周期 | 永久，直到显式删除 | TTL 到期自动淘汰 |
| 典型内容 | `users` 表 | `users:list` 列表缓存、会话、计数器 |

本工程的落法就是这张表的最小实现：用户事实只有库里一份，`users:list` 是库里数据派生的缓存副本——`invalidate` 删掉它，下一次读就会从库重建，所以缓存丢失不丢数据。判断一个东西能不能只放 Redis，就看它丢了能不能从库或上游重建：会话、验证码、计数器可以；订单、账户余额不行。至于 Redis 丰富的结构（hash、set、zset、流），本工程只用到字符串一种——先把读写穿模式立住，结构化用法等业务真的需要再引入，别为用而用。

## 小结

- 接入就是把 redis-py 包成自己的 `get/set/delete` 协议，路由不感知底下是 Redis 还是字典；
- `Redis.from_url` 惰性建连，构造不拨号，第一条命令才连；`decode_responses=True` 让返回值是 `str`，序列化链路不用再管 `bytes`；
- `get_cache()` 第一次调用定实现并缓存成模块级单例，`REDIS_URL` 是唯一开关，实例进程一份、连接池由 redis-py 维护；
- 路由只调三个方法，缓存内容是 JSON 字符串，`source` 字段直接暴露数据来源；
- `MemoryCache` 兜底保证零依赖可跑，`monotonic` 计时、惰性过期，上线填 `REDIS_URL` 自动退场；
- Redis 与 MySQL 的分工按「丢了疼不疼」划：事实数据进库，能重建的副本进缓存，TTL 到期自动淘汰。
