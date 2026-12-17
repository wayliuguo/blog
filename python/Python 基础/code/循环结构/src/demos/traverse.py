def main():
    print('=== 1) for 直接遍历字符串，一次取一个字符 ===')
    word = 'Python'
    for char in word:
        print(char, end=' ')
    print()

    print('\n=== 2) for 遍历列表，一次取一个元素 ===')
    fruits = ['苹果', '香蕉', '橘子']
    for fruit in fruits:
        print('水果:', fruit)

    print('\n=== 3) 配合 len() 按下标遍历 ===')
    print('列表长度:', len(fruits))
    for index in range(len(fruits)):
        print(f'第 {index + 1} 个水果: {fruits[index]}')
