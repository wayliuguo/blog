"""手写迭代器：看清 for 循环背后依次调用了哪些协议方法。"""


class Countdown:
    """手写迭代器：__iter__ 返回自身，__next__ 逐个倒数。"""

    def __init__(self, start):
        self.current = start

    def __iter__(self):
        print('  [协议] __iter__ 被调用，返回迭代器自身')
        return self

    def __next__(self):
        if self.current <= 0:
            print('  [协议] __next__ 抛出 StopIteration')
            raise StopIteration
        self.current -= 1
        print('  [协议] __next__ 返回', self.current + 1)
        return self.current + 1


def main():
    print('=== 1) for 循环背后依次调用什么 ===')
    countdown = Countdown(2)
    for value in countdown:
        print('  [循环体] 拿到', value)

    print('\n=== 2) 耗尽后的迭代器不会重头开始 ===')
    print('第二次 for 同一个对象:', [value for value in countdown])

    print('\n=== 3) for 的等价展开：iter + next + StopIteration ===')
    numbers = [10, 20]
    iterator = iter(numbers)
    while True:
        try:
            value = next(iterator)
        except StopIteration:
            break
        print('  [while] 拿到', value)
    print('list 有 __next__ 吗:', hasattr(numbers, '__next__'), '| 每次 iter 都发新迭代器:', iter(numbers) is iter(numbers))
