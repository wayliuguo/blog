# fastapi-service

《基础知识》《专题》两个板块 13 篇文档的配套服务：用户 CRUD + JWT 登录，默认 SQLite + 进程内缓存，不装 MySQL、Redis 也能直接跑通。

## 结构

```
├── pyproject.toml                 工程声明：依赖、开发依赖、uv_build 包配置
├── .env.example                   环境变量样例：MySQL 与 Redis 的切换写法
├── app/
│   ├── main.py                    创建 app、CORS、耗时中间件、异常处理、路由注册、/health
│   ├── config.py                  pydantic-settings 读环境变量，全部带默认值
│   ├── db.py                      engine、SessionLocal、Base、get_session 依赖
│   ├── cache.py                   Redis 客户端；REDIS_URL 为空时回落进程内字典
│   ├── models.py                  User 表：id、username、email、password_hash、created_at
│   ├── schemas.py                 UserCreate / UserRead / UserUpdate / UserList / LoginRequest / Token
│   ├── security.py                pbkdf2 口令哈希、JWT 签发与解码
│   ├── deps.py                    SessionDep / CacheDep / get_current_user
│   ├── middleware.py              请求耗时日志中间件，回写 X-Process-Time-Ms
│   └── routers/
│       ├── users.py               用户 CRUD、列表缓存、/users/me
│       └── auth.py                表单与 JSON 两种登录换 token
└── scripts/
    └── override_demo.py           演示 app.dependency_overrides 覆盖鉴权依赖
```

## 环境要求

- Python 3.12+，用 uv 管理（`uv python install 3.12`）
- 依赖全部声明在 `pyproject.toml`，首次 `uv sync` 会装进 `.venv/`
- 默认 `DATABASE_URL=sqlite:///./app.db`、`REDIS_URL` 为空，因此**不需要**任何外部服务

## 启动

```bash
cd "python/FastAPI/code/fastapi-service"
uv sync
uv run uvicorn app.main:app --reload
```

- 服务地址 `http://127.0.0.1:8000`
- 自动文档 `http://127.0.0.1:8000/docs`、`http://127.0.0.1:8000/redoc`
- 健康检查 `http://127.0.0.1:8000/health`
- 依赖覆盖演示 `uv run python scripts/override_demo.py`
- 表结构在启动时由 `Base.metadata.create_all` 建好，首次运行会生成 `app.db`

## 切换 MySQL 与 Redis

复制 `.env.example` 为 `.env`（`.env` 已在 `.gitignore` 中，不进版本库），按需改一行即可：

```bash
# MySQL：先建库，再换连接串
DATABASE_URL=mysql+pymysql://user:pass@127.0.0.1:3306/blog

# Redis：填上地址就启用，留空则回落进程内字典
REDIS_URL=redis://127.0.0.1:6379/0
```

环境变量名与 `app/config.py` 的字段一一对应，大小写不敏感；`.env` 不存在时全部走默认值。

## 接口清单

| 方法 | 路径 | 说明 |
|:---|:---|:---|
| `GET` | `/health` | 服务、数据库、缓存后端状态 |
| `POST` | `/users` | 创建用户，返回 201，口令以 pbkdf2 哈希入库 |
| `GET` | `/users?limit=20` | 用户列表，缓存命中时 `source=cache`，否则 `source=db` |
| `GET` | `/users/{id}` | 用户详情，不存在返回 404 |
| `PATCH` | `/users/{id}` | 部分更新，字段全部可选 |
| `DELETE` | `/users/{id}` | 删除用户，返回 204 |
| `POST` | `/auth/login` | 表单登录（`OAuth2PasswordRequestForm`），返回 token |
| `POST` | `/auth/login/json` | JSON 登录，字段同 `LoginRequest` |
| `GET` | `/users/me` | 需 `Authorization: Bearer <token>`，无 token 返回 401 |

## 关键约束

- 口令：`hashlib.pbkdf2_hmac('sha256', ...)` + 16 字节随机盐，存储形态 `pbkdf2_sha256$迭代次数$盐$摘要`，不存明文；
- token：`pyjwt` 签 HS256，`sub` 写用户 id，默认 60 分钟过期；
- 缓存：列表读优先走缓存，写操作后失效，`source` 字段用于区分本次数据来自数据库还是缓存；
- 开发依赖只多一个 `httpx`，`fastapi.testclient.TestClient` 依赖它，`scripts/override_demo.py` 也用它。
