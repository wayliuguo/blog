"""变量是名字，不是盒子：赋值只建立绑定，从不复制对象。"""


def append_tail(items, item):
    before = id(items)
    items.append(item)
    return before == id(items)


def rebind(items):
    items = items + ['y']
    return items


def main():
    print('=== 1) a = b 让两个名字指向同一个对象 ===')

    a = [1, 2, 3]
    b = a
    print('a is b:', a is b)
    a.append(4)
    print('给 a 追加元素后 b 也变了:', b)

    print('\n=== 2) 重新赋值只改名字的绑定目标 ===')

    c = [1, 2, 3]
    d = c
    c = c + [4]
    print('c =', c, '| d =', d)
    print('c is d:', c is d, '（c 已经指向新对象，d 还在旧对象上）')

    print('\n=== 3) 函数传参传的也是引用 ===')

    shared = []
    print('append_tail 内部拿到的还是同一个对象:', append_tail(shared, 'x'))
    print('调用后 shared =', shared)
    print('rebind 只改本地名字，返回新列表:', rebind(shared), '| shared 仍是', shared)

    print('\n=== 4) 可变与不可变：改 list 影响别名，改 str 产生新对象 ===')

    lst = [1, 2]
    alias = lst
    lst += [3]
    print('lst =', lst, '| alias =', alias, '| lst is alias:', lst is alias)

    text = 'py'
    same = text
    text += 'thon'
    print('text =', text, '| same =', same, '| text is same:', text is same)
