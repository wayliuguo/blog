"""set：元素不重复的无序集合，去重与集合运算。"""


def main():
    print('=== 1) 去重：把 list 交给 set，重复的只留一份 ===')
    tags = ['python', 'web', 'python', 'sql', 'web']
    unique = set(tags)
    print('原列表', len(tags), '项，去重后剩', len(unique), '个:', sorted(unique))

    print('\n=== 2) 交集与并集：& 取共同部分，| 合并全部 ===')
    frontend = {'html', 'css', 'javascript', 'python'}
    backend = {'python', 'sql', 'docker'}
    print('前端:', sorted(frontend))
    print('后端:', sorted(backend))
    print('两样都会的（交集）:', sorted(frontend & backend))
    print('会的全部（并集）:', sorted(frontend | backend))
