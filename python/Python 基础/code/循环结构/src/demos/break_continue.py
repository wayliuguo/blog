def main():
    print('=== 1) break：找到第一个能被 7 整除的数，立刻跳出 ===')
    for number in range(20, 40):
        if number % 7 == 0:
            print('第一个能被 7 整除的数:', number)
            break
    print('break 之后的代码照常执行')

    print('\n=== 2) continue：跳过负数，只算正数的和 ===')
    numbers = [3, -1, 4, -5, 2]
    total = 0
    for number in numbers:
        if number < 0:
            continue
        total += number
    print(f'{numbers} 里正数之和 = {total}')

    print('\n=== 3) 把条件反过来写就不用 continue，结果一样 ===')
    total = 0
    for number in numbers:
        if number >= 0:
            total += number
    print('不用 continue 的写法，和也是', total)
