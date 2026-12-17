"""类型注解：运行时只收集元数据，不做任何校验；把关交给静态检查工具。"""

import typing

timeout: int | None = None


def scale(value: float, factor: float = 2.0) -> float:
    return value * factor


def normalize(values: list[str]) -> list[str]:
    return [value.strip().lower() for value in values]


def first(items: typing.Optional[list[int]]) -> int | None:
    return items[0] if items else None


def total(price: float, count: int) -> float:
    return price * count


def main():
    print('=== 1) 注解不产生运行时约束 ===')
    count: int = '不是数字'
    print('注解写 int，实际存的是:', repr(count), '|', type(count).__name__)
    print('传错类型照算:', repr(total('ab', 3)))
    print('模块级变量的注解:', __annotations__)

    print('\n=== 2) 函数签名怎么写全：参数 / 返回值 / 默认值 ===')
    print('scale.__annotations__:', scale.__annotations__)
    print('scale(21) =', scale(21), '| scale(21, factor=0.5) =', scale(21, factor=0.5))

    print('\n=== 3) 容器与联合类型 ===')
    print('normalize(["  Py ", "Vite"]):', normalize(['  Py ', 'Vite']))
    print('first([3, 1, 2]):', first([3, 1, 2]), '| first(None):', first(None))

    print('\n=== 4) 原样收下的注解与解析后的类型 ===')
    print('first.__annotations__:', first.__annotations__)
    hints = typing.get_type_hints(first)
    print('get_type_hints(first):', hints)
    print('Optional[list[int]] 解析后与 list[int] | None 相等:', hints['items'] == list[int] | None)
