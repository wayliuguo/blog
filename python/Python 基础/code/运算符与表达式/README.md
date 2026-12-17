# 运算符与表达式

《运算符与表达式》配套试验工程：七个算术运算符里 `//` 与 `%` 的日常用途、链式比较、`and`/`or` 的短路、`in` 与 `is` 的分工、浮点精度。

## 结构

```
├── pyproject.toml              工程声明：无第三方依赖、五个入口点
└── src/demos/
    ├── __init__.py             包标识
    ├── arithmetic.py           uv run arithmetic：七个算术运算符、奇偶判断与分页计算
    ├── compare.py              uv run compare：比较运算与链式比较 1 < a < 10
    ├── logic.py                uv run logic：and / or / not 与短路
    ├── members.py              uv run members：in / not in、is 与 == 的分工
    └── float_precision.py      uv run float-precision：0.1 + 0.2 != 0.3、round 与 Decimal
```

## 环境要求

- Python 3.12+，用 uv 管理（`uv python install 3.12`）
- 无第三方依赖，首次 `uv run` 会自动建好 `.venv/`

## 运行与预期输出

| 脚本 | 命令 | 预期输出要点 |
| --- | --- | --- |
| 算术运算符 | `uv run arithmetic` | `17 // 5 = 3`、`17 % 5 = 2`；`8 % 2 = 0` 是偶数；47 条记录每页 10 条共 5 页，第 3 页从第 21 条开始 |
| 比较运算 | `uv run compare` | `1 < 7 < 10` 为 `True`、`1 < 25 < 10` 为 `False`，与 `(1 < a) and (a < 10)` 等价 |
| 逻辑与短路 | `uv run logic` | `0 and (1 / 0)` 不报错返回 `0`；`count != 0 and 10 / count` 在 count 为 0 时安全返回 `False`、为 4 时得 `2.5`；空输入被 `or '匿名'` 兜底 |
| 成员与同一性 | `uv run members` | 两个内容相同的列表 `==` 为 `True` 而 `is` 为 `False`；`name is None` 判空 |
| 浮点精度 | `uv run float-precision` | `0.1 + 0.2 = 0.30000000000000004`；`round` 后可与 `0.3` 相等；`Decimal('0.1') + Decimal('0.2') == Decimal('0.3')` 为 `True` |

## 为什么值得跑一遍

- `arithmetic` 把 `//` 和 `%` 放回真实场景：余 0 还是 1 定奇偶，`(total + page_size - 1) // page_size` 一行算出总页数；
- `logic` 用 `0 and (1 / 0)` 不报错这件事演示短路——右边的除法根本没执行，`count != 0 and 10 / count` 一行就替代了嵌套的保护判断；
- `members` 用两个内容相同的列表把 `==`（比值）和 `is`（比同一个对象）分开；
- `float_precision` 先展示 `0.30000000000000004` 这个真实结果，再给出 `round` 与 `Decimal` 两条出路。

本目录所有脚本不写任何文件到磁盘（`.pyc` 缓存由解释器自行生成）。
