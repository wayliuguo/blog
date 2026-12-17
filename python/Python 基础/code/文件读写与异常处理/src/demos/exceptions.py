import traceback


class AppError(Exception):
    """业务异常基类：上层调用方只需要认这一个类型。"""


class ConfigError(AppError):
    """配置缺失或非法。"""


class NotFoundError(AppError):
    """资源不存在。"""


def main():
    print('=== 1) try / except / else / finally 的执行顺序 ===')
    for fail in (False, True):
        print(f'-- fail={fail} --')
        try:
            if fail:
                raise ValueError('参数不合法')
        except ValueError as exc:
            print('  [except] 捕获:', exc)
        else:
            print('  [else] 只在 try 没抛异常时执行')
        finally:
            print('  [finally] 无论如何都执行')

    print('\n=== 2) except 按继承匹配：先写具体，再写一般 ===')
    for exc in (KeyError, IndexError):
        print(f'  {exc.__name__} 的父类是 {exc.__mro__[1].__name__}')
    try:
        {}['port']
    except KeyError as exc:
        print('  具体分支接住 KeyError:', exc)
    except LookupError:
        print('  一般分支兜底 LookupError')

    print('\n=== 3) 裸 except 连 KeyboardInterrupt 都吞 ===')
    try:
        raise KeyboardInterrupt
    except:
        print('  裸 except 吞掉了 KeyboardInterrupt，程序继续跑')

    print('\n=== 4) 自定义异常分层：上层只认基类 ===')
    print('  AppError 的子类:', [cls.__name__ for cls in AppError.__subclasses__()])
    try:
        raise NotFoundError('订单 o-1 不存在')
    except AppError as exc:
        print('  AppError 接住了', type(exc).__name__)

    print('\n=== 5) raise ... from ... 串起因果链 ===')
    try:
        try:
            {}['port']
        except KeyError as exc:
            raise ConfigError('缺少配置项 port') from exc
    except AppError as exc:
        print('  外层:', type(exc).__name__, '-', exc)
        print('  直接原因:', traceback.format_exception_only(type(exc.__cause__), exc.__cause__)[0].strip())
