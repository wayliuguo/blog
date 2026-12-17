"""三种最常见的报错：NameError、TypeError、ZeroDivisionError。"""

import re
import traceback
from pathlib import Path


def tidy(trace):
    # traceback 的 File 行里是本机绝对路径，压成「…/文件名」，输出才稳定可对比
    return re.sub(
        r'File "[^"]+"',
        lambda match: 'File "…/' + Path(match.group()[6:-1]).name + '"',
        trace,
    )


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
