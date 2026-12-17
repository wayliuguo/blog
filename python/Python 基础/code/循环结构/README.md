# 循环结构

《循环结构》配套试验工程：for + range 的配合、遍历 str/list、while 模拟猜数、break 与 continue、for-else、嵌套九九乘法表。

## 结构

```
├── pyproject.toml              工程声明：无第三方依赖、六个入口点
└── src/demos/
    ├── __init__.py             包标识
    ├── for_basic.py            uv run for-basic：range(1, 101) 与累加求和 1..100
    ├── traverse.py             uv run traverse：遍历字符串与列表、配合 len() 按下标走
    ├── while_basic.py          uv run while-basic：模拟猜数（目标 42，序列写死可复现）
    ├── break_continue.py       uv run break-continue：break 跳出、continue 跳过
    ├── loop_else.py            uv run loop-else：循环没被 break 打断时 else 执行
    └── nested.py               uv run nested：两层循环的走法与九九乘法表
```

## 环境要求

- Python 3.12+，用 uv 管理（`uv python install 3.12`）
- 无第三方依赖，首次 `uv run` 会自动建好 `.venv/`

## 运行与预期输出

| 脚本 | 命令 | 预期输出要点 |
| --- | --- | --- |
| 累加求和 | `uv run for-basic` | `range(1, 101)` 共 100 个数；`1 + 2 + ... + 100 = 5050`；步长 2 生成奇数列与倒数列 |
| 遍历 | `uv run traverse` | 字符串逐字符、列表逐元素；`range(len(fruits))` 打出第 1～3 个水果 |
| 模拟猜数 | `uv run while-basic` | 猜的序列固定为 `[50, 30, 42]`：大了、小了、正好，共猜 3 次；条件前置版结果一致 |
| break/continue | `uv run break-continue` | 20..40 里第一个能被 7 整除的是 21，命中即停；跳过 -1 与 -5，正数之和 9 |
| for-else | `uv run loop-else` | 找 100 没找到，else 打出「不在列表里」；找 66 命中 break 跳过 else；标志变量写法等价 |
| 九九乘法表 | `uv run nested` | 3 行示例看内外层走法；内层 `end=' '` 不换行、外层 `print()` 负责换行，共 9 行 |

## 为什么值得跑一遍

- `for-basic` 用 `1 + 2 + ... + 100 = 5050` 这个可手算的结果验证 for + range 的配合；
- `while-basic` 的猜数序列写死在脚本里，每次运行输出一致——while 适合「要循环几次事先不知道」的场景；
- `break-continue` 把两个关键字的行为拆开看：continue 只跳过本轮、break 连后面的轮次一起终止；
- `loop-else` 同时跑「else 执行」和「else 被跳过」两种情形，再对照标志变量写法，看出 else 省掉了一个 found 变量；
- `nested` 先用 3 行的迷你例子摊开内外层的走法，再上九九乘法表。

本目录所有脚本不写任何文件到磁盘（`.pyc` 缓存由解释器自行生成）。
