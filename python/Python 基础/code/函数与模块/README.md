# 函数与模块

《函数与模块》配套试验工程：def 与参数设计、`*args` / `**kwargs`、LEGB 作用域与闭包计数器、import 的执行与缓存、`__name__` 入口判定。

## 结构

```
├── pyproject.toml              工程声明：无第三方依赖、五个入口点
└── src/demos/
    ├── __init__.py             包标识
    ├── functions.py            uv run functions：def、默认参数、return 多值
    ├── args.py                 uv run args：*args、**kwargs、仅关键字参数
    ├── scope.py                uv run scope：LEGB 查找、nonlocal 计数器闭包
    ├── helper.py               被 modules 导入的演示模块（不单独作为入口）
    ├── modules.py              uv run modules：import 两次只执行一次、sys.modules 缓存
    ├── entrypoint.py           uv run entrypoint：__name__ 的两种运行身份
    └── greeter.py              entrypoint 的演示对象：__main__ 分支只在直接运行时生效
```

## 环境要求

- Python 3.12+，用 uv 管理（`uv python install 3.12`）
- 无第三方依赖，首次 `uv run` 会自动建好 `.venv/`

## 运行与预期输出

| 脚本 | 命令 | 预期输出要点 |
| --- | --- | --- |
| 函数基础 | `uv run functions` | 按位置与按名字传参等价；`power(2, 10)` 得 1024；`min_max` 返回值的类型是 `tuple` |
| 参数收集 | `uv run args` | `*args` 收成 `tuple`、`**kwargs` 收成 `dict`；`timeout` 按位置传被 `TypeError` 拒绝 |
| 作用域 | `uv run scope` | Local / Enclosing / Global 各取各的值；计数器连续调用得 `1 2 3` 而不是三个 `1` |
| 模块导入 | `uv run modules` | `[helper]` 模块体日志只出现一次；`sys.modules` 里登记着 `demos.helper` |
| 入口判定 | `uv run entrypoint` | greeter 先以 `__main__` 身份跑一遍、再以 `demos.greeter` 被 import 一遍，两个分支各走各的 |

## 为什么值得跑一遍

- `args` 把多余实参的去向打印出来，`*` 之后只能按名字传的限制用一个真实的 `TypeError` 演示；
- `scope` 的计数器闭包是 nonlocal 的最小可用例，三行声明就让函数记住了状态；
- `modules` 顶部写了两行一模一样的 import，跑一遍就能看到模块体只执行一次；
- `entrypoint` 让同一个 greeter 文件以两种身份各跑一遍，`if __name__ == '__main__'` 守的是什么一目了然。

本目录所有脚本不写任何文件到磁盘（`.pyc` 缓存由解释器自行生成）。
