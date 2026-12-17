"""第一条程序：print、变量、f-string、一个小循环。"""


def main():
    name = 'Python'
    version = 3.12
    print('你好，', name)                      # print 一次可以收多个值，默认用空格隔开
    print(f'{name} {version} 已经跑起来了')    # f-string 把值嵌进字符串

    for i in range(1, 4):
        print(f'第 {i} 次打招呼')
