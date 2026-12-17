# 闭包与装饰器

《闭包与装饰器》配套试验工程：自由变量与 cell 对象、晚绑定陷阱、装饰器本质、functools.wraps、带参数的装饰器。

## 结构

```
├── pyproject.toml              工程声明：无第三方依赖、两个入口点
└── src/demos/
    ├── __init__.py             包标识
    ├── closure.py              uv run closure：闭包捕获、__closure__、nonlocal、晚绑定
    └── decorators.py           uv run decorators：@ 等价改写、wraps、三层嵌套
```

## 环境要求

- Python 3.12+，用 uv 管理（`uv python install 3.12`）
- 无第三方依赖，首次 `uv run` 会自动建好 `.venv/`

## 运行与预期输出

| 脚本 | 命令 | 预期输出要点 |
| --- | --- | --- |
| 闭包 | `uv run closure` | 两个闭包各存一个 factor（2 和 3）；nonlocal 连续累加到 8 且 cell 里可见；晚绑定得 `[2, 2, 2]`、默认参数固定得 `[0, 1, 2]` |
| 装饰器 | `uv run decorators` | `@` 与手工赋值产出同一份包装日志；无 wraps 丢函数名与文档；`retry(3)` 三次失败后抛「重试耗尽」 |

## 为什么值得跑一遍

- `closure` 把捕获的值从 cell 里直接读出来，「环境跟着函数走」不再是比喻；
- `decorators` 用 `manual = log_calls(sub)` 与 `@` 现场对账，等价性一眼看穿；
- `retry(3)` 的三层嵌套放进失败重试这个真实场景，每层的职责清清楚楚。
