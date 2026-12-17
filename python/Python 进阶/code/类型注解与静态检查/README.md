# 类型注解与静态检查

《类型注解与静态检查》配套试验工程：注解的运行时行为、函数签名写全、容器与联合类型、`get_type_hints`、TypeVar 泛型与 Protocol 鸭子类型。

## 结构

```
├── pyproject.toml              工程声明：无第三方依赖、三个入口点
└── src/demos/
    ├── __init__.py             包标识
    ├── annotations.py          uv run annotations：注解不做运行时校验、__annotations__ 与 get_type_hints
    ├── generics.py             uv run generics：TypeVar 泛型函数、dict[str, int] 参数
    └── protocol.py             uv run protocol：Protocol 鸭子类型静态化
```

## 环境要求

- Python 3.12+，用 uv 管理（`uv python install 3.12`）
- 无第三方依赖，首次 `uv run` 会自动建好 `.venv/`；mypy 不进工程依赖，用 `uvx mypy` 临时拉起

## 运行与预期输出

| 脚本 | 命令 | 预期输出要点 |
| --- | --- | --- |
| 注解 | `uv run annotations` | 注解写 `int` 实际存 `str`；`total('ab', 3)` 照算返回 `'ababab'`；`Optional[list[int]]` 解析后与 `list[int] \| None` 相等 |
| 泛型 | `uv run generics` | 同一函数对 `list[int]`、`list[str]` 各取第一个；default 类型对不上运行时也照跑；`dict[str, int]` 只留正数件数 |
| Protocol | `uv run protocol` | `Page`/`Button` 不继承也能传进 `render`；`Badge` 缺 `render()` 要到调用时才报错 |

## 为什么值得跑一遍

- `annotations` 把「注解只被收集、不校验」摊开在眼前，再对比 `__annotations__` 的原样保存与 `get_type_hints` 解析后的差别；
- `generics` 用一个 `TypeVar` 消掉按元素类型抄三遍的重复，也顺带展示泛型冲突同样只有静态检查才拦得住；
- `protocol` 不靠继承就能被 `render` 接受，而名字对不上的 `Badge` 运行时才炸——mypy 本可以提前拦住。
