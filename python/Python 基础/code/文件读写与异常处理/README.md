# 文件读写与异常处理

《文件读写与异常处理》配套试验工程：`with open` 的关闭时机、逐行读写与追加模式、JSON/CSV 的类型差异、异常四分支的执行顺序、`except` 匹配顺序与裸 `except`、自定义异常与 `raise ... from ...`、with 协议类与 `@contextmanager`。

## 结构

```
├── pyproject.toml              工程声明：无第三方依赖、四个入口点
└── src/demos/
    ├── __init__.py             包标识
    ├── text_file.py            uv run text-file：with open、try/finally 兜底、逐行读写、追加模式
    ├── json_csv.py             uv run json-csv：json.dumps/loads 保类型、CSV 全字符串、newline=''
    ├── exceptions.py           uv run exceptions：四分支顺序、先具体后一般、裸 except、自定义异常、raise from
    └── context_manager.py      uv run context-manager：__enter__/__exit__ 协议类、锁支持 with、@contextmanager
```

## 环境要求

- Python 3.12+，用 uv 管理（`uv python install 3.12`）
- 无第三方依赖，首次 `uv run` 会自动建好 `.venv/`

## 运行与预期输出

| 脚本 | 命令 | 预期输出要点 |
| --- | --- | --- |
| 文本文件 | `uv run text-file` | 块内 `file.closed = False`、块外 `True`；`finally` 兜底后同样 `closed = True`；逐行读出三行；追加后 `['第一条', '第二条']`；最后打印本机默认编码与 UTF-8 模式开关 |
| JSON 与 CSV | `uv run json-csv` | `loads` 还原后与原对象相等，类型跟着还原（`int`/`False`/列表）；落盘的 `config.json` 读回 `retries` 仍是整数；CSV 读回的 `score` 是字符串 `'90'` |
| 异常分支 | `uv run exceptions` | 无异常走 `else`、有异常走 `except`，`finally` 两轮都执行；`KeyError` 被具体分支接住；裸 `except` 吞掉 `KeyboardInterrupt`；`AppError` 接住子类 `NotFoundError`；`from` 串出 `KeyError: 'port'` 因果链 |
| 上下文管理器 | `uv run context-manager` | `__enter__` 打开、`__exit__` 关闭；块内抛异常 `__exit__` 照样执行且异常照常上抛；异常穿出后锁已释放；`@contextmanager` 正常与异常两条路径都触发 `finally` 关闭 |

## 为什么值得跑一遍

- `text-file` 把「句柄谁来关」摊开成 `file.closed` 的前后对比，不用 with 的版本就是密密麻麻的 try/finally 样板，两相对照才知道 with 省掉了什么；
- `json-csv` 用同一份数据展示两种格式的本性：JSON 的 `retries` 读回还是整数，CSV 的 `score` 读回是字符串 `'90'`；
- `exceptions` 用 `fail=True/False` 两轮打印 try/except/else/finally 的真实执行顺序，再演示匹配顺序的作用和裸 `except` 的吞噬范围；
- `context-manager` 把协议类和 `@contextmanager` 生成器版放在一起跑，九行协议样板被压成 `yield` 前后两段，省事在哪一目了然。

本目录所有文件写入都发生在 `tempfile.TemporaryDirectory()` 内，退出 with 即自动清理，不在磁盘留痕（`.pyc` 缓存由解释器自行生成）。
