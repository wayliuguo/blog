"""函数：def 绑定名字，参数可以带默认值，return 能一次带回多个值。"""


def greet(name):
    return '你好，' + name


def power(base, exponent=2):
    return base ** exponent


def min_max(numbers):
    return min(numbers), max(numbers)      # 两个值打包成一个 tuple 一起返回


def main():
    print('=== 1) def 定义，按位置或按名字传参 ===')
    print(greet('小明'), '|', greet(name='小红'))

    print('\n=== 2) 默认参数：调用时可以不给 ===')
    print('power(3) =', power(3), '| power(2, 10) =', power(2, 10))

    print('\n=== 3) return 多个值：拿到的其实是一个 tuple ===')
    low, high = min_max([4, 1, 7, 3])
    print('最小:', low, '| 最大:', high, '| 返回值类型:', type(min_max([4, 1, 7, 3])).__name__)
