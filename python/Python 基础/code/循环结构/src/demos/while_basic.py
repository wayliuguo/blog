def main():
    print('=== 1) while True + break：一直猜，猜中为止（序列写死，可复现） ===')
    answer = 42
    guesses = [50, 30, 42]
    count = 0
    while True:
        guess = guesses[count]
        count += 1
        if guess > answer:
            print(f'第 {count} 次猜 {guess}：大了')
        elif guess < answer:
            print(f'第 {count} 次猜 {guess}：小了')
        else:
            print(f'第 {count} 次猜 {guess}：正好，共猜了 {count} 次')
            break

    print('\n=== 2) 把条件写在 while 后面：没猜中就继续循环 ===')
    index = 0
    guess = guesses[index]
    while guess != answer:
        if guess > answer:
            print(f'{guess} 大了')
        else:
            print(f'{guess} 小了')
        index += 1
        guess = guesses[index]
    print(f'退出循环时 guess = {guess}，共猜了 {index + 1} 次')
