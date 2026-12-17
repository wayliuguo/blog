import sys
import tomllib
from importlib.metadata import distribution
from pathlib import Path

from packaging.requirements import Requirement
from packaging.version import Version


def main():
    print('=== 1) pyproject.toml 里声明的依赖 ===')
    with open('pyproject.toml', 'rb') as file:
        project = tomllib.load(file)['project']
    declared = [Requirement(item) for item in project['dependencies']]
    for requirement in declared:
        print('声明:', requirement.name, '| 版本约束:', requirement.specifier)

    print('\n=== 2) 虚拟环境里实际装了什么 ===')
    for requirement in declared:
        installed = distribution(requirement.name).version
        print(
            '已安装:', requirement.name, installed,
            '| 满足约束:', Version(installed) in requirement.specifier,
        )

    print('\n=== 3) 依赖装在工程的哪个位置 ===')
    site_packages = Path(next(path for path in sys.path if path.endswith('site-packages')))
    print('site-packages 相对工程根:', site_packages.relative_to(Path.cwd()))
