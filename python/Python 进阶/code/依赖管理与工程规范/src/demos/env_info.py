import sys
from pathlib import Path


def main():
    print('=== 1) 解释器与虚拟环境 ===')
    print('Python 版本:', sys.version.split()[0])
    print('解释器实现:', sys.implementation.name)
    print('是否运行在虚拟环境中:', sys.prefix != sys.base_prefix)
    print('虚拟环境目录名:', Path(sys.prefix).name)

    print('\n=== 2) 工程根目录怎么认 ===')
    print('当前工作目录名:', Path.cwd().name)
    print('同目录下有 pyproject.toml:', (Path.cwd() / 'pyproject.toml').exists())
    print('同目录下有 uv.lock:', (Path.cwd() / 'uv.lock').exists())
