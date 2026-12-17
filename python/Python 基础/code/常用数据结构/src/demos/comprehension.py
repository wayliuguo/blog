"""推导式：把「建列表的那圈 for 循环」缩成一行。"""


def main():
    print('=== 1) 列表推导式：一轮循环直接建出整个列表 ===')
    squares = [n * n for n in range(1, 6)]
    print('1 到 5 的平方表:', squares)

    print('\n=== 2) 加 if 过滤：只保留满足条件的 ===')
    evens = [n for n in range(1, 11) if n % 2 == 0]
    print('1 到 10 里的偶数:', evens)

    print('\n=== 3) 字典推导式：一轮循环建出整张映射 ===')
    prices = {'苹果': 5, '香蕉': 3, '橘子': 4}
    doubled = {name: price * 2 for name, price in prices.items()}
    print('原价:', prices)
    print('翻倍后:', doubled)
