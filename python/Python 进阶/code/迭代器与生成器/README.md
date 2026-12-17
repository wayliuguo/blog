# 迭代器与生成器

《迭代器与生成器》配套试验工程：手写迭代器协议、yield 暂停恢复、生成器表达式与惰性求值的内存对比。

## 结构

```
├── pyproject.toml              工程声明：无第三方依赖、三个入口点
└── src/demos/
    ├── __init__.py             包标识
    ├── iterators.py            uv run iterators：__iter__/__next__ 协议与 for 的等价展开
    ├── generators.py           uv run generators：yield 暂停恢复、生成器表达式
    └── memory.py               uv run memory：一百万数字的物化 vs 惰性内存对比
```

## 环境要求

- Python 3.12+，用 uv 管理（`uv python install 3.12`）
- 无第三方依赖，首次 `uv run` 会自动建好 `.venv/`

## 运行与预期输出

| 脚本 | 命令 | 预期输出要点 |
| --- | --- | --- |
| 迭代协议 | `uv run iterators` | for 先调 `__iter__` 再反复 `__next__`，`StopIteration` 收尾；耗尽后再 for 得 `[]`；list 无 `__next__` 但每次 `iter()` 发新迭代器 |
| 生成器 | `uv run generators` | 调用返回 `generator`，函数体在第一次 `next` 后才开始；`()` 惰性且只能取一轮；生成器接生成器组成管道 |
| 内存对比 | `uv run memory` | 一百万数字的 list 约 8 MB，生成器约 200 bytes；`sum` 流式算完平方和 |

## 为什么值得跑一遍

- `iterators` 把 for 的三步底层调用打印出来，「迭代器是一次性的」看得见摸得着；
- `generators` 用打印位置证明「调用不执行」，生成器表达式的一次性消费现场演示；
- `memory` 的内存对比是确定性数字：任何人任何机器跑，数值一致，惰性省下的内存一目了然。
