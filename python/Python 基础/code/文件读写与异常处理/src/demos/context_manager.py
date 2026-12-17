import tempfile
import threading
from contextlib import contextmanager
from pathlib import Path


class ManagedFile:
    """把打开/关闭挂进 with 协议：__enter__ 建资源，__exit__ 释放资源。"""

    def __init__(self, path):
        self.path = path
        self.file = None

    def __enter__(self):
        print('  [__enter__] 打开', self.path.name)
        self.file = open(self.path, 'w', encoding='utf-8')
        return self.file

    def __exit__(self, exc_type, exc_value, tb):
        print('  [__exit__] 关闭句柄，异常类型 =', exc_type.__name__ if exc_type else None)
        self.file.close()
        return False        # 不吞异常，照常上抛


@contextmanager
def open_text(path):
    """生成器版：yield 之前是 __enter__，之后是 __exit__。"""
    file = open(path, 'w', encoding='utf-8')
    try:
        yield file
    finally:
        file.close()
        print('  [finally] 句柄已关闭')


def main():
    print('=== 1) 自定义 with 类：进入打开，退出关闭 ===')
    with tempfile.TemporaryDirectory() as work:
        note = Path(work) / 'note.txt'
        with ManagedFile(note) as file:
            print('  块内拿到:', type(file).__name__, '| file.closed =', file.closed)
            file.write('协议类托管的文件\n')
        print('  块外 file.closed =', file.closed)

    print('\n=== 2) 块内抛异常，__exit__ 照样执行 ===')
    with tempfile.TemporaryDirectory() as work:
        note = Path(work) / 'broken.txt'
        try:
            with ManagedFile(note) as file:
                file.write('写一半')
                raise ValueError('块内出错')
        except ValueError as exc:
            print('  异常穿出 with:', exc, '| file.closed =', file.closed)

    print('\n=== 3) 标准库的锁天生支持 with ===')
    lock = threading.Lock()
    with lock:
        print('  块内 lock.locked() =', lock.locked())
    print('  块外 lock.locked() =', lock.locked())
    try:
        with lock:
            raise ValueError('持锁时出错')
    except ValueError:
        print('  异常穿出后锁已释放:', not lock.locked())

    print('\n=== 4) @contextmanager：yield 前是 enter，yield 后是 exit ===')
    with tempfile.TemporaryDirectory() as work:
        note = Path(work) / 'gen.txt'
        with open_text(note) as file:
            file.write('生成器版上下文管理器\n')
        print('  块外 file.closed =', file.closed)
        try:
            with open_text(note) as file:
                raise ValueError('又出错了')
        except ValueError:
            print('  异常路径同样触发 finally 关闭')
