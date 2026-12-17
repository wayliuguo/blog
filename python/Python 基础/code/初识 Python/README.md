# 初识 Python

《初识 Python》配套试验工程：第一条程序（print、变量、f-string、for 循环）、三种常见报错与 traceback 的读法。

## 结构

```
├── pyproject.toml              工程声明：无第三方依赖、两个入口点
└── src/demos/
    ├── __init__.py             包标识
    ├── hello.py                uv run hello：print、变量、f-string、一个小循环
    └── errors.py               uv run errors：NameError / TypeError / ZeroDivisionError 与 traceback
```

## 环境要求

- Python 3.12+，用 uv 管理（`uv python install 3.12`）
- 无第三方依赖，首次 `uv run` 会自动建好 `.venv/`

## 运行与预期输出

| 脚本 | 命令 | 预期输出要点 |
| --- | --- | --- |
| 第一条程序 | `uv run hello` | 问候一行、f-string 一行、循环数到 3；`print('你好，', name)` 的逗号自带一个空格 |
| 三种报错 | `uv run errors` | 三段 traceback：每段最后一行是「错误类型: 消息」，往上依次是 File / 行号 / 出错代码 |

## 为什么值得跑一遍

- `hello` 用最小代码把「赋值 → f-string → 循环 → 打印」串起来，改一行再跑一遍就能验证自己的猜想；
- `errors` 把三种新手最常见的报错各触发一次，traceback 里的路径已压短成「…/文件名」，正好练「从下往上读」：先看最后一行是什么错，再看它上面一行是哪个文件哪一行出的错。

本目录所有脚本不写任何文件到磁盘（`.pyc` 缓存由解释器自行生成）。
