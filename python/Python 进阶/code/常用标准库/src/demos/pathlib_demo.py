"""pathlib：路径拼接、存在判断、glob 遍历；试验文件只建在系统临时目录里。"""

import tempfile
from pathlib import Path


def main():
    print('=== 1) 拼路径用 / ，不再手写字符串 ===')
    log = Path('logs') / 'app' / 'run.log'
    print("Path('logs') / 'app' / 'run.log' =", log)
    print('name:', log.name, '| suffix:', log.suffix, '| parent:', log.parent)

    print('\n=== 2) 存在判断与建文件，写在系统临时目录 ===')
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / 'notes.txt').write_text('hello pathlib', encoding='utf-8')
        (root / 'data.csv').write_text('a,b\n1,2', encoding='utf-8')
        print('notes.txt 存在吗:', (root / 'notes.txt').exists())
        print('missing.log 存在吗:', (root / 'missing.log').exists())

        print('\n=== 3) glob 遍历目录，只留文件名避免打印临时路径 ===')
        for path in sorted(root.glob('*.txt')):
            print('遍历到:', path.name, '| 内容:', path.read_text(encoding='utf-8'))
        print('glob *.log 命中数:', len(list(root.glob('*.log'))))
