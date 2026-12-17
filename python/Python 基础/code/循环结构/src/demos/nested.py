def main():
    print('=== 1) 缩小到 3 行，看两层循环的走法 ===')
    for row in range(1, 4):
        print(f'外层 row = {row} 开始:')
        for col in range(1, 4):
            print(f'  内层 col = {col}，算 {row}×{col} = {row * col}')
        print(f'外层 row = {row} 结束')

    print('\n=== 2) 九九乘法表：内层不换行，外层负责换行 ===')
    for row in range(1, 10):
        for col in range(1, row + 1):
            print(f'{col}×{row}={col * row}', end=' ')
        print()
