def classify_status(code):
    match code:
        case 200 | 201 | 204:
            return '成功'
        case 301 | 302:
            return '重定向'
        case 401 | 403:
            return '权限问题'
        case 404:
            return '资源不存在'
        case _:
            return '其它，去查文档'


def classify_by_if(code):
    if code in (200, 201, 204):
        return '成功'
    elif code in (301, 302):
        return '重定向'
    elif code in (401, 403):
        return '权限问题'
    elif code == 404:
        return '资源不存在'
    else:
        return '其它，去查文档'


def main():
    print('=== 1) match/case 按值分发：HTTP 状态码分类 ===')
    for code in (200, 302, 401, 404, 418):
        print(f'{code} → {classify_status(code)}')

    print('\n=== 2) 同一件事用 if/elif 也能写，两种结果一致 ===')
    codes = (200, 302, 401, 404, 418)
    print('match 的结果:', [classify_status(code) for code in codes])
    print('if 的结果:  ', [classify_by_if(code) for code in codes])
    print('两种写法结果一致:', [classify_status(c) for c in codes] == [classify_by_if(c) for c in codes])
