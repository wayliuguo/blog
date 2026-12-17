# 并发编程入门

《并发编程入门》配套试验工程：threading 起线程与锁、multiprocessing 分进程、asyncio 协程与 gather。

## 结构

```
├── pyproject.toml              工程声明：无第三方依赖、三个入口点
└── src/demos/
    ├── __init__.py             包标识
    ├── threads.py              uv run threads：起线程、Event 钉顺序、Lock 保护计数
    ├── processes.py            uv run processes：固定任务分给 2 个进程、主进程汇总
    └── asyncio_demo.py         uv run asyncio-demo：顺序 await、gather 收集结果
```

## 环境要求

- Python 3.12+，用 uv 管理（`uv python install 3.12`）
- 无第三方依赖，首次 `uv run` 会自动建好 `.venv/`
- Windows 下 multiprocessing 默认 spawn 启动，目标函数已写成模块顶层函数保证可 pickle

## 运行与预期输出

| 脚本 | 命令 | 预期输出要点 |
| --- | --- | --- |
| threads | `uv run threads` | worker-a 三行、worker-b 三行顺序固定，计数 1..6；两个线程各加 500 次后 `counter = 1000` |
| processes | `uv run processes` | 1..50 的和 1275、51..100 的和 3775，主进程汇总 5050；平方结果 `[9, 49, 100, 144]` |
| asyncio-demo | `uv run asyncio-demo` | 协程一按顺序 await 执行；协程二/三并发跑、0.1s 先完成；gather 收齐 `[20, 30]`，合计 60 |

## 为什么值得跑一遍

- `threads` 用 Event 把两个线程的输出顺序钉死，再用 1000 次自增证明锁下结果次次精确；
- `processes` 把 5050 拆给两个进程各算一半，体会「一进程一解释器」与主进程汇总；
- `asyncio-demo` 里三个协程单线程交错执行，「await 让出控制权」的全过程都打在输出上。
