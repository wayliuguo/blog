"""惰性求值与内存：一百万个数字，物化与流式的差距。"""

import sys


def main():
    print('=== 1) 一百万个数字：物化 vs 惰性 ===')
    numbers = list(range(1_000_000))
    squares = (n * n for n in range(1_000_000))
    print('list(range(1_000_000)) 占用:', sys.getsizeof(numbers), 'bytes')
    print('生成器表达式占用:', sys.getsizeof(squares), 'bytes')
    print('内存比:', sys.getsizeof(numbers) // sys.getsizeof(squares), '倍')

    print('\n=== 2) 惰性照样能完成全量计算 ===')
    total = sum(n * n for n in range(1_000_000))
    print('sum 从 0 算到 999999 的平方和:', total)
