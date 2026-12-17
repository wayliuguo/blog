"""list 的增删改查：append 追加、insert 插入、pop 弹出、remove 按值删。"""


def main():
    print('=== 1) 增：append 追到尾部，insert 插到指定位置 ===')
    todos = ['写周报', '评审代码']
    todos.append('回复邮件')          # 追加到尾部
    todos.insert(1, '订会议室')       # 插到下标 1，后面的元素整体后移
    print('todos =', todos)

    print('\n=== 2) 删：pop 按位置弹出，remove 按值删除 ===')
    done = todos.pop()               # 弹出最后一项
    todos.remove('订会议室')          # 删掉第一个匹配的值
    print('弹出的项:', done, '| 剩下的:', todos)

    print('\n=== 3) 改与查：按下标赋值，in 判断存在 ===')
    todos[0] = '写月报'
    print('改后:', todos, '| 里有「写月报」吗:', '写月报' in todos)

    print('\n=== 4) 遍历与计数：for 逐个取，len 数总数 ===')
    print('一共', len(todos), '项')
    for index, item in enumerate(todos):
        print(f'第 {index + 1} 项: {item}')

    print('提醒: insert(0, ...) 是头部插入，要把后面所有元素整体后移，数据一大就慢')
