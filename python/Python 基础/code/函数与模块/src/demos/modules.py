"""import 的完整流程：第一次导入执行模块体，之后再导入直接走缓存。"""

import sys

from demos import helper             # 第一次导入：helper 的模块体在这里执行
from demos import helper             # 第二次导入：sys.modules 里已有，模块体不再执行


def main():
    print('[modules] 两次 import 都写完了，helper 的模块体日志只出现一次')
    print('sys.modules 里有登记:', 'demos.helper' in sys.modules)
    print('helper 的模块名:', helper.__name__)
    print('调用 helper 的函数:', helper.describe())
