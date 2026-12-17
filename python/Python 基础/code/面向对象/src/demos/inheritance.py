class Animal:
    def speak(self):
        return '...'


class Dog(Animal):
    def speak(self):
        return '汪 <- ' + super().speak()


class A:
    def ping(self):
        return 'A'


class B(A):
    def ping(self):
        return 'B -> ' + super().ping()


class C(A):
    def ping(self):
        return 'C -> ' + super().ping()


class D(B, C):
    def ping(self):
        return 'D -> ' + super().ping()


class Engine:
    def start(self):
        return '引擎启动'


class Car:
    def __init__(self):
        self.engine = Engine()      # 持有组件，而不是继承它

    def start(self):
        return '汽车: ' + self.engine.start()


def main():
    print('=== 1) 单继承：super() 交给 MRO 上的下一个类 ===')
    print('Dog().speak() =', Dog().speak())
    print('Dog.__mro__ =', ' -> '.join(cls.__name__ for cls in Dog.__mro__))

    print('\n=== 2) 多继承：MRO 是一条线性顺序，不是「就近取一个」 ===')
    print('D.__mro__ =', ' -> '.join(cls.__name__ for cls in D.__mro__))
    print('D().ping() =', D().ping())

    print('\n=== 3) 组合优先于继承：持有组件而不是变成子类 ===')
    print('Car().start() =', Car().start())
