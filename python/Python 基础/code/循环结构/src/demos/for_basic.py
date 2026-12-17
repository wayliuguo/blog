def main():
    print('=== 1) range(1, 101) 是 1 到 100 的数列 ===')
    numbers = list(range(1, 101))
    print('前 5 个:', numbers[:5], '| 后 3 个:', numbers[-3:], '| 共', len(numbers), '个数')

    print('\n=== 2) for + range 累加求和 ===')
    total = 0
    for number in range(1, 101):
        total += number
    print('1 + 2 + ... + 100 =', total)

    print('\n=== 3) range 的第三个参数是步长 ===')
    print('range(1, 10, 2):', list(range(1, 10, 2)))
    print('range(10, 0, -2):', list(range(10, 0, -2)))
