def main():
    print('=== 1) 循环没被 break 打断，else 执行：给出「没找到」提示 ===')
    scores = [58, 71, 66, 90]
    target = 100
    for score in scores:
        if score == target:
            print(f'找到了 {target}')
            break
    else:
        print(f'{target} 不在 {scores} 里')

    print('\n=== 2) 被 break 打断，else 被跳过 ===')
    target = 66
    for score in scores:
        if score == target:
            print(f'找到了 {target}，break 连 else 一起跳过')
            break
    else:
        print('这行永远不会执行')

    print('\n=== 3) 等价的标志变量写法，体会 else 省掉了什么 ===')
    target = 100
    found = False
    for score in scores:
        if score == target:
            found = True
            break
    if not found:
        print('标志变量写法同样给出「没找到」，但要多养一个 found 变量')
