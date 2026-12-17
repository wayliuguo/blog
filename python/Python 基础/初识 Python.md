# 初识 Python

环境装起来、第一条程序跑起来、第一段 traceback 读懂——这三件事各用一个试验打通，Python 就算真正上手了。

## 启动

本板块每个 `code/<篇名>/` 都是一个独立的 uv 工程，进入工程目录后用 `uv run <入口点>` 执行对应试验，脚本与小节的对应关系见各工程 README 的脚本清单：

```bash
cd "code/初识 Python"
uv run hello        # 第一条程序：print、变量、f-string、for 循环
```

## 三行命令怎么把环境装起来？

装 uv、装解释器、建工程，三步各一行（组）。uv 是全板块唯一的工具，它把解释器版本、虚拟环境、依赖、入口点一起管掉；官方安装脚本把 uv 装进用户目录，不动系统 Python。

```bash
# 1) 装 uv：装进用户目录（Windows 在 %USERPROFILE%\.local\bin），重开终端即可用
irm https://astral.sh/uv/install.ps1 | iex       # Windows（PowerShell）
wget -qO- https://astral.sh/uv/install.sh | sh   # Linux / macOS

# 2) 装 uv 托管的解释器：CPython 3.12 装在用户目录，已装过会直接提示 already installed
uv python install 3.12

# 3) 建第一个工程并跑起来
uv init first-app        # 生成工程骨架
cd first-app
uv run first-app         # 首次运行：建 .venv → 把工程装进去 → 执行入口点
```

第 2 行把解释器交给 uv 托管：版本装在用户目录、按工程选用，卸载不留残渣，`uv python list` 随时看本机有哪些版本，`uv python pin 3.12` 可以把版本钉进 `.python-version`。

第 3 行的 `uv init first-app` 生成一个打包工程：`pyproject.toml`（工程声明）、`.python-version`（固定为 3.12）、`src/first_app/`（一个带 `main()` 的包），并且已经把 `first-app = "first_app:main"` 写进 `[project.scripts]`——这就是入口点的雏形。`uv run first-app` 做三件事：确认 `.venv` 存在且与声明一致、把工程以可编辑方式装进虚拟环境、调用入口点对应的 `main()`；终端打出 `Hello from first-app!` 说明整条链通了。注意 `uv run` 后面要跟入口点名，不带命令它会报错并列出当前环境里可用的命令。

首次运行会多打几行环境进度（Using CPython、Creating virtual environment…），之后只剩程序输出，本文档的「实测输出」都省略了这些进度行。之后每个 `code/<篇名>/` 都是同样结构的工程，环境装这一遍就够。

## 第一条程序长什么样？

一个函数加几行打印。变量直接赋值，不写类型；`f'…'` 前缀 f 的字符串里，`{}` 会被替换成变量或表达式的值。

> 摘自 `./code/初识 Python/src/demos/hello.py`

```python
def main():
    name = 'Python'
    version = 3.12
    print('你好，', name)                      # print 一次可以收多个值，默认用空格隔开
    print(f'{name} {version} 已经跑起来了')    # f-string 把值嵌进字符串

    for i in range(1, 4):
        print(f'第 {i} 次打招呼')
```

实测输出（`uv run hello`）：

```
你好， Python
Python 3.12 已经跑起来了
第 1 次打招呼
第 2 次打招呼
第 3 次打招呼
```

三个细节都在输出里：`print` 收多个值时用空格隔开，第一行「你好，」和 Python 之间的空格不是手打的；`for i in range(1, 4)` 是左闭右开，数到 3 为止；`main()` 本身没有魔法，是 `pyproject.toml` 里 `hello = "demos.hello:main"` 把命令 hello 接到了这个函数。

## REPL 和脚本文件有什么区别？

REPL（交互式解释器）每敲一行立刻求值并回显，适合试语法；脚本文件从上到下整体执行，能存进版本库、按入口点复跑。进 REPL：工程目录里运行 `uv run python`，退出敲 `exit()`。

REPL 交互实录（工程目录里运行 `uv run python` 进入）：

```pycon
>>> name = 'Python'
>>> f'你好，{name}'
'你好，Python'
>>> 2 ** 10
1024
>>> len('你好，Python')
9
>>> print('脚本里要自己写 print，REPL 才自动回显')
脚本里要自己写 print，REPL 才自动回显
```

两种回显形态要分清：直接敲表达式，REPL 自动打印结果的 repr，所以字符串带引号（`'你好，Python'`）；`print` 的输出不带引号。脚本文件里没有任何自动回显，看不到东西的地方多半是漏了 `print`。日常写代码以脚本为主，REPL 留给「这一行到底返回什么」的验算。

## 报错了先看什么？

先看 traceback 的最后一行：错误类型和消息都在那里，再往上找出错位置——整段 traceback 要从下往上读。errors.py 把三种新手最常见的报错各触发一次，用 try/except 接住后打印完整现场：

> 摘自 `./code/初识 Python/src/demos/errors.py`

```python
def show(label, action):
    print(f'--- {label} ---')
    try:
        action()
    except Exception:
        print(tidy(traceback.format_exc().rstrip()))


def main():
    show('NameError：用了没定义的名字', lambda: print(mesage))
    show('TypeError：类型不支持这个操作', lambda: print(1 + '1'))
    show('ZeroDivisionError：除数是零', lambda: print(10 / 0))
```

实测输出（`uv run errors`）：

```
--- NameError：用了没定义的名字 ---
Traceback (most recent call last):
  File "…/errors.py", line 20, in show
    action()
  File "…/errors.py", line 26, in <lambda>
    show('NameError：用了没定义的名字', lambda: print(mesage))
                                                      ^^^^^^
NameError: name 'mesage' is not defined
--- TypeError：类型不支持这个操作 ---
Traceback (most recent call last):
  File "…/errors.py", line 20, in show
    action()
  File "…/errors.py", line 27, in <lambda>
    show('TypeError：类型不支持这个操作', lambda: print(1 + '1'))
                                                        ~~^~~~~
TypeError: unsupported operand type(s) for +: 'int' and 'str'
--- ZeroDivisionError：除数是零 ---
Traceback (most recent call last):
  File "…/errors.py", line 20, in show
    action()
  File "…/errors.py", line 28, in <lambda>
    show('ZeroDivisionError：除数是零', lambda: print(10 / 0))
                                                      ~~~^~~
ZeroDivisionError: division by zero
```

从下往上读：最后一行 `NameError: name 'mesage' is not defined` 告诉你是什么错；它上面的 `File "…/errors.py", line 26, in <lambda>` 告诉你在哪个文件哪一行，`^^^^^^` 直接把出事的词标出来——`mesage` 少写了一个 s。再往上每一层 `File / 行号 / 函数` 是调用链，开头的 `Traceback (most recent call last)` 意思是「最后的调用最晚发生」，所以案发现场永远在最底下。

三种错误的语义记一遍就够：NameError 名字没定义（常是拼错）；TypeError 类型不支持这个操作（`1 + '1'` 数字加字符串）；ZeroDivisionError 除数是零。脚本里的 `tidy()` 把 traceback 里的本机绝对路径压成「…/文件名」，你自己在终端里跑会看到完整路径，形态一致。

## 本板块的配套代码怎么跑？

每个 `code/<篇名>/` 都是一个独立 uv 工程，结构和前面 `uv init` 生成的一样；入口点登记在工程 `pyproject.toml` 的 `[project.scripts]` 里，一篇通常两到四个。进入工程目录，`uv run <入口点>` 即可：

```bash
cd "code/初识 Python"
uv run hello      # 第一条程序
uv run errors     # 三种常见报错与 traceback
```

首次 `uv run` 会自动建 `.venv/` 并装好工程本身，之后秒出结果。每篇文档开头「启动」段给的就是对应命令，完整清单（含每个脚本的预期输出要点）在工程 README 的「运行与预期输出」表里，那是唯一出处。

## 小结

- uv 一条链管环境：`uv python install 3.12` 托管解释器、`uv init` 出工程骨架、`uv run <入口点>` 同步环境并执行；
- `[project.scripts]` 把命令名接到「包.模块:函数」，这是 `uv run` 能找到代码的原因；
- 变量直接赋值不用声明类型；f-string 的 `{}` 嵌值；`print` 多个值自动用空格隔开；
- REPL 自动回显表达式的 repr，脚本必须自己 `print`；写代码以脚本为主，REPL 用来验算；
- traceback 从下往上读：最后一行是「错误类型: 消息」，往上一层 `File / 行号 / 函数` 定位案发现场；
- 三种高频报错先记住：NameError 多半是拼错名字，TypeError 是类型不搭，ZeroDivisionError 是除数为零。
