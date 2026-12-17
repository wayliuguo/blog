# 常用标准库

《常用标准库》配套试验工程：pathlib、json、datetime、logging、re 五个高频模块的最小可跑试验。

## 结构

```
├── pyproject.toml              工程声明：无第三方依赖、五个入口点
└── src/demos/
    ├── __init__.py             包标识
    ├── pathlib_demo.py         uv run pathlib：Path 拼接 / 存在判断 / glob 遍历
    ├── json_demo.py            uv run json：dumps/loads、ensure_ascii、indent
    ├── datetime_demo.py        uv run datetime：timedelta、strftime/strptime（写死日期）
    ├── logging_demo.py         uv run logging：级别、logger 名、setLevel 开关
    └── regex_demo.py           uv run regex：预编译、命名分组、贪婪与非贪婪
```

## 环境要求

- Python 3.12+，用 uv 管理（`uv python install 3.12`）
- 无第三方依赖，首次 `uv run` 会自动建好 `.venv/`

## 运行与预期输出

| 脚本 | 命令 | 预期输出要点 |
| --- | --- | --- |
| pathlib | `uv run pathlib` | `/` 拼出 `logs\app\run.log`；`exists()` 一真一假；glob 只命中 `notes.txt`；试验文件写在系统临时目录并自动清理 |
| json | `uv run json` | 默认 dumps 中文变 `\u` 转义；`ensure_ascii=False` 输出原文；loads 还原出 `dict` 且与原字典相等 |
| datetime | `uv run datetime` | 全部写死日期：`+timedelta(days=3)` 得 2026-01-18；strftime/strptime 互逆且相等 |
| logging | `uv run logging` | INFO 起滤掉 DEBUG；输出带 `app.post` logger 名；`setLevel(ERROR)` 后只剩 ERROR |
| regex | `uv run regex` | 预编译得 `Pattern`；命名分组按名取值；贪婪吞整段、非贪婪逐个拆标签 |

## 为什么值得跑一遍

- `pathlib` 把「拼字符串」换成 `/` 运算符与属性读取，试验文件只进临时目录、退出自动清理；
- `json` 用一次真实的 `\u` 转义输出解释 ensure_ascii 的来龙去脉；
- `datetime` 全部用写死日期，任何人任何时间跑，输出一模一样；
- `logging` 现场演示级别过滤与 `setLevel` 静音，这是 print 做不到的；
- `regex` 的贪婪/非贪婪对比只用一行 HTML 就能看出差别。
