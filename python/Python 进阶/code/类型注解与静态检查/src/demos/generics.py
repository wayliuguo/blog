"""TypeVar 泛型函数：返回类型跟着容器里的元素类型走。"""

from typing import TypeVar

T = TypeVar('T')


def first_or_default(items: list[T], default: T) -> T:
    return items[0] if items else default


def only_positive(counts: dict[str, int]) -> dict[str, int]:
    return {name: count for name, count in counts.items() if count > 0}


def main():
    print('=== 1) 同一个函数，容器里装什么类型就返回什么类型 ===')
    print('first_or_default([3, 1, 2], 0):', first_or_default([3, 1, 2], 0))
    print("first_or_default(['py', 'go'], ''):", first_or_default(['py', 'go'], ''))
    print("first_or_default([], '默认'):", first_or_default([], '默认'))
    print('first_or_default([3, 1, 2], "oops") 照样跑:', first_or_default([3, 1, 2], 'oops'))

    print('\n=== 2) 容器参数把键和值的类型都交代清楚 ===')
    cart = {'键盘': 2, '鼠标': 0, '显示器': 1}
    print('只保留正数件数:', only_positive(cart))
