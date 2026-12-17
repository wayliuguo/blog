"""json：序列化与反序列化；默认为什么把中文变 \\u 转义。"""

import json


def main():
    post = {'标题': '类型注解', '标签': ['Python', '静态检查'], '阅读数': 128}

    print('=== 1) 默认序列化把非 ASCII 字符变成 \\u 转义 ===')
    print('默认 dumps:', json.dumps(post))

    print('\n=== 2) ensure_ascii=False + indent 得到可直接阅读的文本 ===')
    print(json.dumps(post, ensure_ascii=False, indent=2))

    print('\n=== 3) loads 把 JSON 文本还原成 Python 对象 ===')
    pretty = json.dumps(post, ensure_ascii=False)
    restored = json.loads(pretty)
    print('还原后的类型:', type(restored).__name__)
    print('还原后的值:', restored)
    print('与原字典相等:', restored == post)
