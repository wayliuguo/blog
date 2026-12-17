from decimal import Decimal


def main():
    print('=== 1) 0.1 + 0.2 不等于 0.3 ===')
    print('0.1 + 0.2 =', 0.1 + 0.2)
    print('0.1 + 0.2 == 0.3:', 0.1 + 0.2 == 0.3)

    print('\n=== 2) 用 round 收敛到可比较的精度 ===')
    print('round(0.1 + 0.2, 10) == 0.3:', round(0.1 + 0.2, 10) == 0.3)
    print('显示时保留两位小数:', round(0.1 + 0.2, 2))

    print('\n=== 3) 需要精确比较时用 Decimal（按十进制算） ===')
    print("Decimal('0.1') + Decimal('0.2') =", Decimal('0.1') + Decimal('0.2'))
    print("Decimal('0.1') + Decimal('0.2') == Decimal('0.3'):", Decimal('0.1') + Decimal('0.2') == Decimal('0.3'))
