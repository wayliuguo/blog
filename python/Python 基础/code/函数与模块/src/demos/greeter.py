"""被 entrypoint 载入的演示模块：同一个文件，运行身份不同，__name__ 就不同。"""

print(f'[greeter] 模块体执行，__name__ = {__name__}')

if __name__ == '__main__':
    print('[greeter] 你好！直接运行时才会走到这一行')
else:
    print('[greeter] 被 import 时走不到 __main__ 分支')
