"""re 预编译、命名分组、贪婪与非贪婪。"""

import re


def main():
    print('=== 1) 预编译 + 命名分组：一次写好，处处按名取值 ===')
    text = '2026-01-15 用户 u1001 登录，2026-01-16 用户 u2002 登出'
    pattern = re.compile(r'(?P<date>\d{4}-\d{2}-\d{2}) 用户 (?P<uid>u\d{4})')
    print('产物:', type(pattern).__name__, '| 分组名:', list(pattern.groupindex))
    for match in pattern.finditer(text):
        print('日期:', match.group('date'), '| 用户:', match.group('uid'))

    print('\n=== 2) 贪婪与非贪婪：只差一个问号 ===')
    html = '<b>粗体</b><i>斜体</i>'
    print('贪婪  :', re.findall(r'<.*>', html))
    print('非贪婪:', re.findall(r'<.*?>', html))
