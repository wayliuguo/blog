"""被 modules 导入的演示模块：模块体只在第一次 import 时执行。"""

print(f'[helper] 模块体执行，__name__ = {__name__}')


def describe():
    return 'helper 里的函数被调用'


def main():
    print('[helper] 自己的 describe():', describe())
