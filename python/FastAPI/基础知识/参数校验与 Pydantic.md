# 参数校验与 Pydantic

校验发生在路由函数执行之前：数据不合法就 422，函数体根本不会跑。Pydantic v2 接管的是同一件事的两面——宽松模式下尽力做类型转换，转不动就给出结构化的错误；把「转换何时发生、错误长什么样」搞清楚，校验层就不用靠试。

## 启动

工程在 `python/FastAPI/code/fastapi-service/`，进入目录起服务：

```bash
cd "code/fastapi-service"
uv run uvicorn app.main:app --reload
```

校验行为在进程内即可复现：TestClient 发请求、`model_validate` 直接喂字典，两条路走的是同一套校验器。

## 校验发生在哪一步，谁把它拦下来？

请求体在进函数前就被请求模型校验掉。`UserCreate` 的三个字段各带约束：

> 摘自 `../code/fastapi-service/app/schemas.py`

```python
class UserCreate(BaseModel):
    username: str = Field(pattern=USERNAME_PATTERN, examples=['well'])
    email: str = Field(pattern=EMAIL_PATTERN, max_length=120, examples=['well@example.com'])
    password: str = Field(min_length=8, max_length=64)
```

两种典型错法，实测响应体（`POST /users`）：

```
缺 email -> 422
{"detail": [{"type": "missing", "loc": ["body", "email"], "msg": "Field required",
             "input": {"username": "tom", "password": "s3cret-pass"}}]}

password 传数字 -> 422
{"detail": [{"type": "string_type", "loc": ["body", "password"],
             "msg": "Input should be a valid string", "input": 123}]}
```

`loc` 指出出错位置（`body` / `query` / `path` + 字段名），`type` 是错误种类，`msg` 是英文说明。函数没执行、异常没出现——校验器在参数绑定阶段就把请求挡了回去。

## 字段约束是怎么落到校验器上的？

约束写在 `Field` 里，规则抽成模块级常量，创建与更新两套模型共用同一条正则：

> 摘自 `../code/fastapi-service/app/schemas.py`

```python
USERNAME_PATTERN = r'^[A-Za-z0-9_]{3,50}$'
EMAIL_PATTERN = r'^[^@\s]+@[^@\s]+\.[^@\s]+$'
```

常见的约束与报错 `type` 的对应关系：

| 约束 | 违反时的 `type` |
|:--|:--|
| 字段缺失 | `missing` |
| 类型不匹配（str 收到 int） | `string_type` |
| `min_length` / `max_length` | `string_too_short` / `string_too_long` |
| `pattern` 整串匹配 | `string_pattern_mismatch` |
| `Query(ge=1, le=100)` | `greater_than_equal` / `less_than_equal` |

`examples` 只影响 `/docs` 里的示例值，不参与校验。邮箱用正则而不是 `EmailStr`：后者要额外装 `email-validator`，为一个字段多一条依赖不划算；真要严格校验，加依赖换类型是一行的事。

## 类型转换什么时候做，什么时候拒绝？

Pydantic v2 默认宽松模式（lax）：常见字符串形态会自动转成目标类型，转不动才报错。实测输出（`UserRead.model_validate({...})`，字典里全是字符串）：

```
id 字段类型: int | created_at 类型: datetime
```

`'1'` 变成了 `int`，`'2024-01-01T00:00:00'` 变成了 `datetime`——这是宽松转换的正面收益：JSON 里一切都是字符串，由校验器统一收敛成 Python 类型。反面同样明确：方向反了就拒绝，`password` 传数字 123 报 `string_type`（str 不收 int），路径参数同理，实测输出（`GET /users/abc`）：

```
GET /users/abc -> 422 int_parsing ['path', 'user_id']
```

`'abc'` 转不成 `int`，`type` 是 `int_parsing`，`loc` 里带 `path`。规则一句话：str → int/datetime 这类「由窄到宽的解析」会做，int → str 这类「猜意图的收窄」不做；日期时间、UUID、枚举都属于前者。

## 嵌套模型怎么组合？

模型字段可以是另一个模型，校验递归进行，错误 `loc` 会带上嵌套路径。列表接口的响应模型只有三层：

> 摘自 `../code/fastapi-service/app/schemas.py`

```python
class UserList(BaseModel):
    total: int
    source: Literal['db', 'cache']
    items: list[UserRead]
```

`items` 是 `list[UserRead]`，每个元素单独过一遍 `UserRead` 的校验与裁剪；`source` 用 `Literal` 把取值钉死成两个字符串。路由里 ORM 对象列表被逐个喂进模型：

> 摘自 `../code/fastapi-service/app/routers/users.py`

```python
    result = UserList(total=total, source='db', items=[UserRead.model_validate(user) for user in users])
```

实测输出（`GET /users?limit=1`，看嵌套结构）：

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

嵌套不是深拷贝：`UserRead.model_validate(user)` 每次现场转换，`total` 与 `items` 的口径由外层模型保证一致。

## 部分更新用什么表达「不传即不改」？

把字段全部设为可选，默认值 `None`，再在路由里剔掉没传的键：

> 摘自 `../code/fastapi-service/app/schemas.py`

```python
class UserUpdate(BaseModel):
    username: str | None = Field(default=None, pattern=USERNAME_PATTERN)
    email: str | None = Field(default=None, pattern=EMAIL_PATTERN, max_length=120)
    password: str | None = Field(default=None, min_length=8, max_length=64)
```

注意约束仍然生效：传了 `email` 就要符合正则，「可选」放宽的是「要不要传」，不是「传什么都行」。路由里 `model_dump(exclude_none=True)` 把没传的键剔掉，剩下的才落库：

> 摘自 `../code/fastapi-service/app/routers/users.py`

```python
    changes = payload.model_dump(exclude_none=True)
    password = changes.pop('password', None)
    for field, value in changes.items():
        setattr(user, field, value)
    if password is not None:
        user.password_hash = hash_password(password)
```

`password` 单独拎出来是因为落库前要转哈希，不能直接 `setattr`。实测输出（`PATCH` 只传 `email`）：

```
PATCH /users/1 -> 200 well2@example.com
```

「不传」等于「不改」，PATCH 的语义才立得住。

## 校验失败的响应结构是固定的吗？

是。所有 422 都走同一个默认处理器，错误永远是 `{"detail": [ {...}, ... ]}` 数组，每个元素五个字段：

| 字段 | 含义 | 例 |
|:--|:--|:--|
| `loc` | 出错位置，从外到内 | `["body", "email"]` |
| `type` | 错误种类 | `missing` |
| `msg` | 英文说明 | `Field required` |
| `input` | 原始输入 | `123` |
| `ctx` | 约束上下文，仅带约束的错误有 | `{"min_length": 8}` |

口令不足 8 位时 `type` 为 `string_too_short`、`ctx` 附 `{"min_length": 8}`；`ctx` 只在带约束的错误上出现。要改成中文提示，就注册 `RequestValidationError` 的异常处理器，按 `type` 映射文案——结构不动，只换 `msg`，前端解析逻辑不用改。

## 小结

- 校验在参数绑定阶段完成，不合格直接 422，函数体不执行；
- 约束写在 `Field` 里，规则抽成常量复用；`examples` 只进文档不进校验；
- 宽松模式做「由窄到宽」的解析（str→int/datetime），int→str 一律拒绝；
- 嵌套模型递归校验，`loc` 带嵌套路径，`Literal` 把取值钉死；
- PATCH 用「字段全可选 + `exclude_none=True`」表达「不传即不改」，约束对传了的字段仍然生效；
- 422 结构全局统一（`loc`/`type`/`msg`/`input`/`ctx`），要中文化就在 `RequestValidationError` 处理器里按 `type` 映射。
