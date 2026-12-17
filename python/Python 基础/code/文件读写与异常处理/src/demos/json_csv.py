import csv
import json
import tempfile
from pathlib import Path

CONFIG = {
    'app': 'file-demo',
    'debug': False,
    'retries': 3,
    'tags': ['io', 'errors'],
}


def main():
    print('=== 1) json.dumps：内存对象变成一段文本 ===')
    text = json.dumps(CONFIG, ensure_ascii=False, indent=2)
    print('  dumps 出来的文本前两行:')
    for line in text.splitlines()[:2]:
        print('   ', line)
    restored = json.loads(text)
    print('  loads 还原后与原对象相等:', restored == CONFIG)
    print('  类型跟着还原:', type(restored['retries']).__name__, restored['debug'], restored['tags'])

    print('\n=== 2) 配置落盘到 tempdir，再读回来 ===')
    with tempfile.TemporaryDirectory() as work:
        path = Path(work) / 'config.json'
        path.write_text(text, encoding='utf-8')
        loaded = json.loads(path.read_text(encoding='utf-8'))
        print('  落盘的文件名:', path.name)
        print('  读回后 retries 仍是整数:', isinstance(loaded['retries'], int))

    print('\n=== 3) csv 写一行记录、读一行记录 ===')
    with tempfile.TemporaryDirectory() as work:
        path = Path(work) / 'users.csv'
        row = {'name': 'well', 'role': 'admin', 'score': 90}
        with open(path, 'w', encoding='utf-8', newline='') as file:   # newline='' 防 Windows 多出空行
            writer = csv.DictWriter(file, fieldnames=list(row))
            writer.writeheader()
            writer.writerow(row)
        print('  csv 原文:', path.read_text(encoding='utf-8').splitlines())
        with open(path, encoding='utf-8', newline='') as file:
            records = list(csv.DictReader(file))
        print('  读回一行:', records[0])
        print('  score 读回是字符串:', repr(records[0]['score']))
