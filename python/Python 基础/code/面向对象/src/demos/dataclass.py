from dataclasses import dataclass, field


class BrokenOrder:
    def __init__(self, order_id, items=[]):
        self.order_id = order_id
        self.items = items


@dataclass
class Order:
    order_id: str
    items: list[str] = field(default_factory=list)


def main():
    print('=== 1) 默认参数写成 []，所有实例共用同一个列表 ===')
    b1 = BrokenOrder('o-1')
    b2 = BrokenOrder('o-2')
    b1.items.append('键盘')
    print('b1.items =', b1.items, '| b2.items =', b2.items)

    print('\n=== 2) @dataclass 自动生成 __init__ / __repr__ / __eq__ ===')
    o1 = Order('o-1')
    o2 = Order('o-1')
    o1.items.append('键盘')
    print('repr:', o1)
    print('字段不同时 o1 == o2:', o1 == o2)
    print('字段全同时 Order(o-3) == Order(o-3):', Order('o-3') == Order('o-3'))

    print('\n=== 3) field(default_factory=...) 每个实例拿到新列表 ===')
    print('o1.items 与 o2.items 是同一个对象吗:', o1.items is o2.items)
