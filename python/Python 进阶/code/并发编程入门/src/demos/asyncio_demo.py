"""asyncio：单线程里的协程，await 让出控制权，gather 汇总结果。"""

import asyncio


async def fetch(name: str, delay: float, value: int) -> int:
    print(f'{name}: 开始等待 {delay}s')
    await asyncio.sleep(delay)
    print(f'{name}: 完成，带回 {value}')
    return value


async def main_async() -> int:
    print('=== 1) 顺序 await：两个协程按写下的顺序执行 ===')
    first = await fetch('协程一', 0.1, 10)
    print('顺序 await 拿到:', first)

    print('\n=== 2) asyncio.gather：并发跑，结果按提交顺序收齐 ===')
    results = await asyncio.gather(
        fetch('协程二', 0.1, 20),
        fetch('协程三', 0.2, 30),
    )
    print('gather 收齐:', results)
    return first + sum(results)


def main():
    total = asyncio.run(main_async())
    print('全部结果合计:', total)
