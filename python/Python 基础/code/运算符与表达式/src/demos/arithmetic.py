def main():
    print('=== 1) 七个算术运算符 ===')
    a, b = 17, 5
    print('17 + 5 =', a + b, '| 17 - 5 =', a - b, '| 17 * 5 =', a * b)
    print('17 / 5 =', a / b, '| 17 // 5 =', a // b, '| 17 % 5 =', a % b)
    print('2 ** 10 =', 2 ** 10)

    print('\n=== 2) % 的日常用途：奇偶判断 ===')
    for n in (3, 8, 15):
        print(f'{n} % 2 = {n % 2}，余 0 是偶数，余 1 是奇数')

    print('\n=== 3) // 的日常用途：分页计算 ===')
    total, page_size = 47, 10
    print('总页数（47 条记录、每页 10 条）:', (total + page_size - 1) // page_size)
    print('第 3 页从第几条开始（从 1 数）:', (3 - 1) * page_size + 1)
