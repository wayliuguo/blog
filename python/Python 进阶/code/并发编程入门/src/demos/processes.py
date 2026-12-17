"""multiprocessing：把固定任务分给两个进程，主进程汇总；一进程一解释器。"""

import multiprocessing


def partial_sum(start: int, end: int) -> int:
    """顶层函数才能被 Windows 的 spawn 启动方式 pickle 给子进程。"""
    return sum(range(start, end))


def square(value: int) -> int:
    return value * value


def main():
    print('=== 1) 求和任务分给两个进程，主进程汇总 ===')
    with multiprocessing.Pool(processes=2) as pool:
        sums = pool.starmap(partial_sum, [(1, 51), (51, 101)])
    print('进程 1 算 1..50 的和:', sums[0])
    print('进程 2 算 51..100 的和:', sums[1])
    print('主进程汇总:', sum(sums))

    print('\n=== 2) 映射任务分给两个进程 ===')
    with multiprocessing.Pool(processes=2) as pool:
        squares = pool.map(square, [3, 7, 10, 12])
    print('平方结果:', squares)
