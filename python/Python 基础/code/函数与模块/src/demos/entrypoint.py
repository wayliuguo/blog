"""入口判定：被 import 时 __name__ 是模块名，以 __main__ 身份执行时才是 '__main__'。"""

import runpy


def main():
    print(f'[entrypoint] entrypoint 自己的 __name__ = {__name__}')

    namespace = runpy.run_module('demos.greeter', run_name='__main__')
    print(f'[entrypoint] 以 __main__ 身份跑完，greeter 的 __name__ = {namespace["__name__"]}')

    from demos import greeter

    print(f'[entrypoint] 被 import 后 greeter.__name__ = {greeter.__name__}')
