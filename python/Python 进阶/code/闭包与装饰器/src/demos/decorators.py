"""装饰器：函数作参数与返回值，@ 只是赋值语句的语法糖。"""

import functools


def log_calls(func):
    def wrapper(*args, **kwargs):
        print('  [包装] 进入', func.__name__, '参数', args)
        result = func(*args, **kwargs)
        print('  [包装] 离开', func.__name__)
        return result

    return wrapper


@log_calls
def add(a, b):
    """两数相加。"""
    return a + b


def sub(a, b):
    return a - b


def without_wraps(func):
    def wrapper(*args, **kwargs):
        return func(*args, **kwargs)

    return wrapper


def with_wraps(func):
    @functools.wraps(func)
    def wrapper(*args, **kwargs):
        return func(*args, **kwargs)

    return wrapper


@without_wraps
def load_plain():
    """读取配置。"""
    return {'debug': False}


@with_wraps
def load_wrapped():
    """读取配置。"""
    return {'debug': False}


def retry(times):
    def decorator(func):
        @functools.wraps(func)
        def wrapper(*args, **kwargs):
            for attempt in range(1, times + 1):
                try:
                    return func(*args, **kwargs)
                except ValueError as error:
                    print('  [重试] 第', attempt, '次失败:', error)
            raise ValueError('重试耗尽')

        return wrapper

    return decorator


@retry(3)
def flaky(value):
    if value < 10:
        raise ValueError('数值太小')
    return value


def main():
    print('=== 1) @ 等价于一条赋值语句 ===')
    add(1, 2)
    manual = log_calls(sub)
    manual(10, 4)
    print('add 与 manual 都是普通函数对象:', type(add).__name__, type(manual).__name__)

    print('\n=== 2) 少了 wraps，函数名与文档都被顶掉 ===')
    print('无 wraps:', load_plain.__name__, '/', load_plain.__doc__)
    print('有 wraps:', load_wrapped.__name__, '/', load_wrapped.__doc__)
    print('add 的 __doc__（同样没 wraps）:', add.__doc__)

    print('\n=== 3) 带参数的装饰器：三层嵌套各收一层 ===')
    print('flaky(15) =', flaky(15))
    try:
        flaky(3)
    except ValueError as error:
        print('最终抛出:', error)
