"""yield 把函数变成生成器：调用只造对象，next 才执行到下一个 yield。"""


def count_up(limit):
    print('  [函数体] 开始执行')
    for n in range(limit):
        yield n
        print('  [函数体] 从 yield', n, '处恢复')


def main():
    print('=== 1) 调用生成器函数只造对象，不执行函数体 ===')
    gen = count_up(2)
    print('返回值类型:', type(gen).__name__)
    print('第一次 next 取到', next(gen))
    print('第二次 next 取到', next(gen))
    try:
        next(gen)
    except StopIteration:
        print('第三次 next：StopIteration，函数体已走完')

    print('\n=== 2) 生成器表达式：[] 物化，() 惰性 ===')
    eager = [n * n for n in range(10)]
    lazy = (n * n for n in range(10))
    print('类型:', type(eager).__name__, 'vs', type(lazy).__name__)
    print('取两个:', next(lazy), next(lazy), '| 剩下的:', list(lazy), '| 再取:', list(lazy))
    print('eager 随时可下标:', eager[0], eager[-1])

    print('\n=== 3) 生成器接生成器：管道边流边过滤 ===')
    pipeline = (n * n for n in range(10))
    evens = (x for x in pipeline if x % 2 == 0)
    print('平方后取偶数:', list(evens))
