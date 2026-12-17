def main():
    print('=== 1) in / not in 判断「在不在里面」 ===')
    fruits = ['苹果', '香蕉', '橘子']
    print('苹果 在 fruits 里:', '苹果' in fruits)
    print('西瓜 在 fruits 里:', '西瓜' in fruits)
    print('西瓜 不在 fruits 里:', '西瓜' not in fruits)
    print('子串也算在内:', '哈' in '你好哈')

    print('\n=== 2) == 比值，is 比「是不是同一个对象」 ===')
    a = [1, 2, 3]
    b = [1, 2, 3]
    print('a == b（值相等）:', a == b, '| a is b（同一个对象）:', a is b)

    print('\n=== 3) is 的日常用途只有一条：判断 None ===')
    name = None
    print('name is None:', name is None)
    name = '小明'
    print('name is None:', name is None)
