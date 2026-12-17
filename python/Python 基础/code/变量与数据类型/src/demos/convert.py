"""类型转换 int()/float()/str()/bool()：能转的、会翻车的、bool 的假值。"""


def main():
    print('=== 1) 数字之间互转、字符串转数字 ===')
    print('int(3.9) =', int(3.9), '（直接截断，不是四舍五入）')
    print('float(2) =', float(2), '| str(42) →', repr(str(42)))
    for text in ['42', '3.5', 'abc']:
        try:
            print(f'int({text!r}) =', int(text))
        except ValueError as exc:
            print(f'int({text!r}) 翻车:', exc)

    print('\n=== 2) bool() 只认这几种假值 ===')
    falsy = [0, 0.0, '', [], None, False]
    print('这些全是假值:', falsy)
    print('bool 依次是:', [bool(item) for item in falsy])
    print('看着像零但非空的字符串、列表都是真值:', bool('0'), bool([0]))
