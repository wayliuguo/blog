"""作用域：LEGB 从里往外找，nonlocal 让内层函数改写外层变量。"""

level = 'G 全局'


def read_local():
    level = 'L 局部'               # 局部变量遮住了同名的全局变量
    return level


def read_enclosing():
    level = 'E 外层函数'

    def inner():
        return level               # 内层没有，就往外层找

    return inner()


def make_counter():
    count = 0

    def tick():
        nonlocal count             # 声明改写的是外层函数的 count
        count += 1
        return count

    return tick


def main():
    print('=== 1) LEGB：从 Local 一层层往外找 ===')
    print('Local:', read_local(), '| Enclosing:', read_enclosing(), '| Global:', level)

    print('\n=== 2) nonlocal 计数器：闭包把 count 存了下来 ===')
    counter = make_counter()
    print('连续调用:', counter(), counter(), counter())
