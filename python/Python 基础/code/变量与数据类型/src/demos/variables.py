"""五种基本类型与 type()：类型跟对象走，名字只是标签。"""


def main():
    print('=== 1) 五种基本类型与 type() ===')
    print('10 →', type(10).__name__, '| 3.14 →', type(3.14).__name__)
    print("'text' →", type('text').__name__, '| True →', type(True).__name__)
    print('None →', type(None).__name__)

    print('\n=== 2) 名字不锁类型，重新赋值就换绑定 ===')
    value = 100
    print('value =', value, '| 类型:', type(value).__name__)
    value = '一百'
    print('value =', value, '| 类型:', type(value).__name__)

    print('\n=== 3) None 用 is 判断，bool 只有 True / False ===')
    result = None
    print('result is None:', result is None)
    flags = [True, False, 1 == 1]
    print('flags:', flags, '| 类型:', type(flags[0]).__name__)
