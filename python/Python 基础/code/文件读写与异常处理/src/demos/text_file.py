import locale
import sys
import tempfile
from pathlib import Path


def write_manually(work):
    """不用 with 的等价写法：try/finally 里手动 close。"""
    path = Path(work) / 'manual.txt'
    file = open(path, 'w', encoding='utf-8')      # 打开即占用句柄，责任转到自己手上
    try:
        file.write('不用 with 就得自己兜底关闭\n')
    finally:
        file.close()
    return file.closed


def main():
    print('=== 1) with open：写一个 txt 再读回来 ===')
    with tempfile.TemporaryDirectory() as work:
        note = Path(work) / 'note.txt'            # pathlib 拼路径，不手写分隔符
        with open(note, 'w', encoding='utf-8') as file:
            file.write('文件读写从 with open 开始\n')
            file.write('encoding 写明 utf-8，读写用同一套约定\n')
            print('  块内 file.closed =', file.closed)
        print('  块外 file.closed =', file.closed)
        with open(note, encoding='utf-8') as file:
            print('  read() 读回', len(file.read()), '个字符')

    print('\n=== 2) 不用 with，就得手写 try/finally 兜底 ===')
    with tempfile.TemporaryDirectory() as work:
        print('  finally 关闭后 file.closed =', write_manually(work))

    print('\n=== 3) 一行一行写、一行一行读 ===')
    with tempfile.TemporaryDirectory() as work:
        lines = Path(work) / 'lines.txt'
        with open(lines, 'w', encoding='utf-8') as file:
            file.writelines(['第一行\n', '第二行\n', '第三行\n'])
        with open(lines, encoding='utf-8') as file:
            for number, line in enumerate(file, start=1):    # 文件对象自己就是迭代器，逐行惰性读
                print(f'  第{number}行:', line.rstrip('\n'))

    print('\n=== 4) 追加模式 a：不清空旧内容 ===')
    with tempfile.TemporaryDirectory() as work:
        log = Path(work) / 'log.txt'
        with open(log, 'w', encoding='utf-8') as file:
            file.write('第一条\n')
        with open(log, 'a', encoding='utf-8') as file:       # 'a' 在尾部续写；'w' 会清空重写
            file.write('第二条\n')
        with open(log, encoding='utf-8') as file:
            print('  追加后的全部行:', file.read().splitlines())

    print('\n=== 5) 不写 encoding，就落到平台默认字符集 ===')
    print('  本机 open() 的默认编码:', locale.getpreferredencoding(False))
    print('  UTF-8 模式（PYTHONUTF8）开关:', sys.flags.utf8_mode)
