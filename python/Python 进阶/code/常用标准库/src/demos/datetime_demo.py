"""datetime：全部用写死的日期做加减与格式化，输出不随运行时刻漂移。"""

from datetime import datetime, timedelta


def main():
    published = datetime(2026, 1, 15, 9, 30, 0)
    deadline = datetime(2026, 2, 1)

    print('=== 1) timedelta 做日期加减 ===')
    print('发布时刻:', published)
    print('三天后:', published + timedelta(days=3))
    print('距离截稿还有:', deadline - published)

    print('\n=== 2) strftime 把时间变成字符串 ===')
    print('%Y-%m-%d %H:%M 格式:', published.strftime('%Y-%m-%d %H:%M'))
    print('%Y年%m月%d日 格式:', published.strftime('%Y年%m月%d日'))

    print('\n=== 3) strptime 把字符串变回时间 ===')
    parsed = datetime.strptime('2026-01-15 09:30', '%Y-%m-%d %H:%M')
    print('解析结果:', parsed)
    print('与写死时刻相等:', parsed == published)
