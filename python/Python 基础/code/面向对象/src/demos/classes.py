class Account:
    total_created = 0        # 类属性：属于类，所有实例共享
    tags = []                # 可变类属性：共享的是同一个列表对象

    def __init__(self, owner, balance=0):
        self.owner = owner          # 实例属性：属于当前实例
        self.balance = balance      # 走 property 的 setter，做校验
        Account.total_created += 1  # 必须用类名自增，才是改类属性

    def deposit(self, amount):
        self.balance += amount      # self.xxx = ... 同样会触发 setter
        return self.balance

    @property
    def balance(self):
        return self._balance

    @balance.setter
    def balance(self, value):
        if value < 0:
            raise ValueError(f'余额不能为负: {value}')
        self._balance = value


def main():
    print('=== 1) 类属性属于类，实例属性属于实例 ===')
    a = Account('well', 100)
    b = Account('ada', 50)
    print('Account.total_created =', Account.total_created)
    print('a.__dict__ =', a.__dict__)
    print('"total_created" 在 a.__dict__ 里吗:', 'total_created' in a.__dict__)

    print('\n=== 2) 方法的第一个参数就是实例本身 ===')
    print('a.deposit 的类型:', type(a.deposit).__name__)
    print('Account.deposit 的类型:', type(Account.deposit).__name__)
    print('Account.deposit(a, 20) 与 a.deposit(20) 等价:', Account.deposit(a, 20), a.deposit(20))

    print('\n=== 3) 可变类属性被所有实例共享 ===')
    a.tags.append('vip')
    print('a.tags =', a.tags, '| b.tags =', b.tags, '| 是同一个对象:', a.tags is b.tags)
    b.total_created = 999
    print('b.total_created = 999 之后，Account.total_created 仍是', Account.total_created)

    print('\n=== 4) property 让方法以属性形式访问并校验 ===')
    print('a.balance =', a.balance, '| a.deposit(30) =', a.deposit(30))
    try:
        a.balance = -5
    except ValueError as exc:
        print('非法赋值被拒绝:', exc)
