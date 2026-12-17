import json
import sys
from pathlib import Path

import demos.env_info


def shorten(entry):
    path = Path(entry) if entry else Path.cwd()
    try:
        return str(path.relative_to(Path.cwd()))
    except ValueError:
        return path.name


def main():
    entries = [entry for entry in sys.path if not entry.endswith('.exe')]

    print('=== 1) sys.path 里的三类目录 ===')
    print('条目总数:', len(entries))
    print('解释器自带库:', shorten(next(entry for entry in entries if entry.endswith('.zip'))))
    print('标准库目录:', shorten(next(entry for entry in entries if entry.endswith('Lib'))))
    print('第三方包目录:', shorten(next(entry for entry in entries if entry.endswith('site-packages'))))

    print('\n=== 2) 标准库与工程内的包都靠它被找到 ===')
    print('标准库 json 模块:', Path(json.__file__).parent.name)
    print('工程内的 demos 包:', Path(demos.env_info.__file__).parent.relative_to(Path.cwd()))
