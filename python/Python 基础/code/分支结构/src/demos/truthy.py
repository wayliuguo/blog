def main():
    print('=== 1) 哪些值在 if 里被当作假 ===')
    for value in ('', 0, [], None, '文本', 42, [1, 2]):
        print(f'bool({value!r}) =', bool(value))

    print('\n=== 2) 笨写法与真值写法，结果一致 ===')
    items = []
    print('len(items) == 0:', len(items) == 0, '| not items:', not items)
    count = 0
    print('count == 0:', count == 0, '| not count:', not count)

    print('\n=== 3) 真值判定直接放进 if ===')
    name = ''
    if not name:
        print('名字是空串：请填写姓名')
    cart = ['键盘', '鼠标']
    if cart:
        print(f'购物车有 {len(cart)} 件商品')
