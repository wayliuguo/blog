"""字符串常用方法：split 拆开 → 逐段处理 → join 拼回去。"""

RAW = '  alice@example.com ; bob@test.cn ;carol@demo.io  '


def main():
    print('=== 1) split 拆开、strip 去掉两端的空白 ===')
    parts = RAW.split(';')                       # 按分号拆成列表
    emails = [part.strip() for part in parts]    # 逐段清理空白
    print('拆成', len(parts), '段，清理后:', emails)

    print('\n=== 2) find 定位、startswith 判断开头 ===')
    first = emails[0]
    print('@ 在 first 的下标:', first.find('@'), '| 以 alice 开头:', first.startswith('alice'))

    print('\n=== 3) replace 替换、join 拼回去 ===')
    renamed = [email.replace('@example.com', '@company.com') for email in emails]
    print('替换域名后:', ' | '.join(renamed))
