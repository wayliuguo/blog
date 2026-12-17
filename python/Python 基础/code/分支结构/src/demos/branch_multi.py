def grade_of(score):
    if score >= 90:
        return '优'
    elif score >= 80:
        return '良'
    elif score >= 60:
        return '及格'
    else:
        return '不及格'


def main():
    print('=== 1) elif 从上往下检查，命中即停 ===')
    for score in (95, 88, 73, 59, 90, 80, 60):
        print(f'{score} 分 → {grade_of(score)}')

    print('\n=== 2) 顺序写反，结果全变：把 >= 60 放在最上面 ===')
    for score in (95, 73):
        if score >= 60:
            label = '及格'
        elif score >= 80:
            label = '良'
        elif score >= 90:
            label = '优'
        else:
            label = '不及格'
        print(f'{score} 分 → {label}')
