"""闭包：内层函数捕获外层变量，状态存在 cell 对象里。"""


def make_multiplier(factor):
    def multiply(n):
        return n * factor

    return multiply


def counter():
    total = 0

    def add(n):
        nonlocal total
        total += n
        return total

    return add


def main():
    print('=== 1) 闭包把定义时的环境打包带走 ===')
    double = make_multiplier(2)
    triple = make_multiplier(3)
    print('double(5) =', double(5), '| triple(5) =', triple(5))
    print('各自捕获的 factor:', double.__closure__[0].cell_contents, triple.__closure__[0].cell_contents)
    print('__closure__ 类型:', type(double.__closure__).__name__, '| 单元类型:', type(double.__closure__[0]).__name__)

    print('\n=== 2) nonlocal 改写的正是 cell 里那个值 ===')
    tick = counter()
    print('连续调用:', tick(1), tick(2), tick(5))
    print('cell 里存下来的总和:', tick.__closure__[0].cell_contents)

    print('\n=== 3) 捕获的是变量，不是当时的值 ===')
    late = [lambda: i for i in range(3)]
    fixed = [lambda i=i: i for i in range(3)]
    print('晚绑定:', [f() for f in late], '| 默认参数固定:', [f() for f in fixed])
    print('模块级普通函数没有 cell:', counter.__closure__)
