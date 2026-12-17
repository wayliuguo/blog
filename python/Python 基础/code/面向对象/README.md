# 面向对象

《面向对象》配套试验工程：类属性与实例属性的边界、绑定方法里的 `self`、`property` 校验、继承与 MRO、`@dataclass` 的可变默认值。

## 结构

```
├── pyproject.toml              工程声明：无第三方依赖、三个入口点
└── src/demos/
    ├── __init__.py             包标识
    ├── classes.py              uv run classes：类属性 / 实例属性、self、property
    ├── inheritance.py          uv run inheritance：单继承、多继承 MRO、组合优先
    └── dataclass.py            uv run dataclass：@dataclass 生成的方法、default_factory
```

## 环境要求

- Python 3.12+，用 uv 管理（`uv python install 3.12`）
- 无第三方依赖，首次 `uv run` 会自动建好 `.venv/`

## 运行与预期输出

| 脚本 | 命令 | 预期输出要点 |
| --- | --- | --- |
| 类与属性 | `uv run classes` | `total_created` 不在 `a.__dict__` 里；`a.deposit` 是 `method`、`Account.deposit` 是 `function`；两个实例的 `tags` 是同一个对象；`-5` 赋值被 property 拒绝 |
| 继承与 MRO | `uv run inheritance` | `Dog.__mro__` 为 `Dog -> Animal -> object`；`D.__mro__` 为 `D -> B -> C -> A -> object`，`D().ping()` 输出 `D -> B -> C -> A`；`Car` 走组合 |
| dataclass | `uv run dataclass` | `b2.items` 被 `b1` 污染；`repr` 自动生成；`o1.items is o2.items` 为 `False` |

## 为什么值得跑一遍

- `classes` 把「类属性属于类、实例属性属于实例」摊开成 `__dict__`，property 的校验挂在读写钩子上；
- `inheritance` 打印出 MRO 这条真实查找路径，`D().ping()` 的 `D -> B -> C -> A` 说明 `super()` 是按 MRO 走一遍，而不是每个子类各调一次父类；
- `dataclass` 先用一次污染事故说明可变默认值的代价，再看 `field(default_factory=list)` 怎么修掉它。

本目录所有脚本不写任何文件到磁盘（`.pyc` 缓存由解释器自行生成）。
