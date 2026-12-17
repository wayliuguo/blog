"""*args 收集多余的位置参数，**kwargs 收集多余的关键字参数。"""


def collect(first, *args, **kwargs):
    return first, args, kwargs


def connect(host, port=5432, *, timeout=30):     # * 之后只能用关键字传参
    return f'{host}:{port}（超时 {timeout} 秒）'


def main():
    print('=== 1) 多余的实参去哪了：*args 与 **kwargs ===')
    first, args, kwargs = collect('head', 1, 2, 3, mode='fast', retry=3)
    print('第一个参数:', first)
    print('*args 收到:', args, '| 类型:', type(args).__name__)
    print('**kwargs 收到:', kwargs, '| 类型:', type(kwargs).__name__)

    print('\n=== 2) 仅关键字参数：写在 * 之后的必须按名字传 ===')
    print(connect('db.local'))
    print(connect('db.local', port=6543, timeout=5))
    try:
        connect('db.local', 6543, 10)
    except TypeError as exc:
        print('把 timeout 按位置传:', exc)
