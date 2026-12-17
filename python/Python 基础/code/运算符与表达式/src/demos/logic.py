def main():
    print('=== 1) and / or / not 的基本结果 ===')
    print('True and False:', True and False, '| True or False:', True or False, '| not True:', not True)

    print('\n=== 2) 短路：左边的值已经能定结果，右边根本不算 ===')
    print('0 and (1 / 0) 没有报错，返回:', 0 and (1 / 0))
    print('1 or (1 / 0) 也没有报错，返回:', 1 or (1 / 0))

    print('\n=== 3) and 当条件闸门：左边为假，除法不会执行 ===')
    count = 0
    print('count = 0 时，count != 0 and 10 / count 的结果:', count != 0 and 10 / count)
    count = 4
    print('count = 4 时，count != 0 and 10 / count 的结果:', count != 0 and 10 / count)

    print('\n=== 4) or 兜底默认值：左边有值就用左边 ===')
    entered = ''
    print('空输入时，entered or "匿名" 的结果:', entered or '匿名')
    entered = '小明'
    print('有输入时，entered or "匿名" 的结果:', entered or '匿名')
