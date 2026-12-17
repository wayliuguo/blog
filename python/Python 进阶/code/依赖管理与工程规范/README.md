# 依赖管理与工程规范

《依赖管理与工程规范》配套试验工程：解释器与虚拟环境识别、依赖声明与实际安装对照、`sys.path` 查找顺序。

## 结构

```
├── pyproject.toml              工程声明：依赖 packaging、三个入口点
├── uv.lock                     锁文件：依赖的确切版本与哈希
├── .python-version             本工程固定的解释器版本
└── src/demos/
    ├── __init__.py             包标识
    ├── env_info.py             uv run env：解释器版本、虚拟环境、工程根识别
    ├── deps_info.py            uv run deps：声明依赖 vs 实际安装版本
    └── import_path.py          uv run module-path：sys.path 的三类目录
```

## 环境要求

- Python 3.12+，用 uv 管理（`uv python install 3.12`）
- 唯一第三方依赖 `packaging`，首次 `uv run` 会自动装进 `.venv/`

## 运行与预期输出

| 脚本 | 命令 | 预期输出要点 |
| --- | --- | --- |
| 解释器与实体环境 | `uv run env` | 版本 3.12.x、`是否运行在虚拟环境中: True`、`.venv` |
| 依赖对照 | `uv run deps` | 声明 `packaging` 约束 `>=24.0`，已安装版本满足约束，site-packages 位于 `.venv\Lib\site-packages` |
| 模块查找 | `uv run module-path` | `sys.path` 7 条，含 `Lib` 与 `.venv\Lib\site-packages`；`demos` 包来自 `src\demos` |

## 为什么值得跑一遍

- `env` 证明入口点执行时用的是 `.venv` 里的解释器，不是系统 Python；
- `deps` 把「声明」和「实际安装」分两栏摆出来，环境没同步时一眼能看出来；
- `module-path` 解释了「自己写的包为什么能 import」「同名文件为什么会盖掉标准库」。
