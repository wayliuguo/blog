"""dict：把键映射到值，get 带默认值，items 遍历，词频统计例题。"""


def main():
    print('=== 1) 增删改查：赋值即插入或更新 ===')
    scores = {'alice': 90}
    scores['bob'] = 85               # 新键，就是插入
    scores['alice'] = 95             # 旧键，就是更新
    print('alice =', scores['alice'], '| bob =', scores['bob'])

    print('\n=== 2) get 查可能缺失的键，缺了给默认值；del 按键删除 ===')
    print('carol 的分数:', scores.get('carol', '缺考'))
    del scores['bob']
    print('删除 bob 后:', list(scores))

    print('\n=== 3) 遍历：items 一次拿到键和值 ===')
    for name, score in scores.items():
        print(name, '->', score)

    print('\n=== 4) 例题：统计一段文本的词频 ===')
    text = 'apple banana apple cherry banana apple'
    counts = {}
    for word in text.split():
        counts[word] = counts.get(word, 0) + 1
    for word, count in counts.items():
        print(word, '出现', count, '次')
