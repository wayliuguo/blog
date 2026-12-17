"""threading：起线程、join 收口、Event 钉顺序、Lock 保护共享计数器。"""

import threading

counter = 0
lock = threading.Lock()
a_done = threading.Event()


def worker_a() -> None:
    global counter
    for item in ('订单 1', '订单 2', '订单 3'):
        with lock:
            counter += 1
            print(f'worker-a: {item} 入账，计数 = {counter}')
    a_done.set()


def worker_b() -> None:
    global counter
    a_done.wait()  # 等 a 打完三行再打，输出顺序就固定了
    for item in ('结算 1', '结算 2', '结算 3'):
        with lock:
            counter += 1
            print(f'worker-b: {item} 结清，计数 = {counter}')


def add_many(times: int) -> None:
    global counter
    for _ in range(times):
        with lock:
            counter += 1


def main():
    global counter  # main 里要重置共享计数器，须声明用模块级的 counter
    print('=== 1) 两个线程各打几行：Event 钉先后，Lock 保护计数 ===')
    t1 = threading.Thread(target=worker_a)
    t2 = threading.Thread(target=worker_b)
    t1.start()
    t2.start()
    t1.join()
    t2.join()
    print('join 收口，两线程都结束后 counter =', counter)

    print('\n=== 2) 高频自增也必须在锁内做 ===')
    counter = 0
    adders = [threading.Thread(target=add_many, args=(500,)) for _ in range(2)]
    for t in adders:
        t.start()
    for t in adders:
        t.join()
    print('两个线程各加 500 次：counter =', counter)
