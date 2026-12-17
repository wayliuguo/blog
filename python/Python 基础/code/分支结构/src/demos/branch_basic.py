def parity_label(number):
    if number % 2 == 0:
        return f'{number} 是偶数'
    else:
        return f'{number} 是奇数'


def main():
    print('=== 1) if 单分支：条件不成立就什么都不做 ===')
    score = 85
    if score >= 60:
        print(f'{score} 分，及格了')
    print('这行不归 if 管，无论条件真假都会执行')

    print('\n=== 2) if-else：两条路必走一条 ===')
    for number in (8, 7):
        print(parity_label(number))
