# 变量与数据类型

《变量与数据类型》配套试验工程：五种基本类型与 `type()`、类型转换的坑、f-string 格式规格、名字绑定与可变性。

## 结构

```
├── pyproject.toml              工程声明：无第三方依赖、四个入口点
└── src/demos/
    ├── __init__.py             包标识
    ├── variables.py            uv run variables：int / float / str / bool / None 与 type()
    ├── convert.py              uv run convert：类型转换与陷阱（int('abc')、bool 假值）
    ├── strings.py              uv run strings：f-string 对齐 / 补零 / 千分位 / 百分比
    └── references.py           uv run references：赋值绑定、传参共享、可变与不可变
```

## 环境要求

- Python 3.12+，用 uv 管理（`uv python install 3.12`）
- 无第三方依赖，首次 `uv run` 会自动建好 `.venv/`

## 运行与预期输出

| 脚本 | 命令 | 预期输出要点 |
| --- | --- | --- |
| 基本类型 | `uv run variables` | 五种类型的 `type()` 名称；同一名字先绑 `int` 再绑 `str`；`result is None` 为 `True` |
| 类型转换 | `uv run convert` | `int('3.5')`、`int('abc')` 抛 `ValueError`；六个假值全 `False`；`bool('0')` 是 `True` |
| f-string | `uv run strings` | `<` `>` `*^` 三种对齐；`00042` 补零、`1,234,567` 千分位、`3.14` 定点、`87.2%` 百分比 |
| 名字绑定 | `uv run references` | `a is b` 为 `True` 且改 `a` 波及 `b`；`append_tail` 返回 `True`、`shared` 变成 `['x']`；`text += 'thon'` 后 `same` 仍是 `'py'` |

## 为什么值得跑一遍

- `variables` / `convert` 把「类型跟对象走、名字只是标签」和六个假值摊开在输出里，改一行再跑一遍就能验证自己的猜想；
- `strings` 用竖线把对齐宽度可视化，数字格式一行一个知识点；
- `references` 用一个 `is` 把赋值、传参、可变性三层「名字 vs 对象」串起来，看得出赋值从不复制。

本目录所有脚本不写任何文件到磁盘（`.pyc` 缓存由解释器自行生成）。
