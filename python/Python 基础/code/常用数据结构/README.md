# 常用数据结构

《常用数据结构》配套试验工程：list 的增删改查、字符串方法的拆装流水线、set 去重与集合运算、dict 词频统计、切片与推导式入门。

## 结构

```
├── pyproject.toml              工程声明：无第三方依赖、六个入口点
└── src/demos/
    ├── __init__.py             包标识
    ├── list_ops.py             uv run list-ops：append / insert / pop / remove、遍历与 len
    ├── str_methods.py          uv run str-methods：split → strip / find / replace → join
    ├── set_ops.py              uv run set-ops：去重、交集、并集
    ├── dict_ops.py             uv run dict-ops：键值增删改查、get 默认值、词频统计
    ├── slicing.py              uv run slicing：正负索引、步长、[::-1]、切片是新列表
    └── comprehension.py        uv run comprehension：列表 / 字典推导式入门
```

## 环境要求

- Python 3.12+，用 uv 管理（`uv python install 3.12`）
- 无第三方依赖，首次 `uv run` 会自动建好 `.venv/`

## 运行与预期输出

| 脚本 | 命令 | 预期输出要点 |
| --- | --- | --- |
| list 增删改查 | `uv run list-ops` | `insert(1, ...)` 后其余元素整体后移；`pop` 弹出尾项、`remove` 按值删；`in` 判断存在；结尾提示头部插入要整体后移、数据一大就慢 |
| 字符串方法 | `uv run str-methods` | `split(';')` 拆成 3 段、`strip` 清理空白；`find('@')` 得 5；`replace` 换域名后 `join` 拼回 |
| set 去重 | `uv run set-ops` | 5 项去重剩 3 个；交集只留 `python`；并集合并 6 个技能 |
| dict 词频 | `uv run dict-ops` | 同键再赋值是更新；`get('carol', '缺考')` 兜底；`apple 出现 3 次` |
| 切片 | `uv run slicing` | `days[-1]` 是周五；`[1:3]` 含头不含尾；`[::-1]` 反转；改切片原列表不变 |
| 推导式 | `uv run comprehension` | 平方表 `[1, 4, 9, 16, 25]`；偶数 `[2, 4, 6, 8, 10]`；字典推导一轮建出整张映射 |

## 为什么值得跑一遍

- `list_ops` 把最常用的增删改查四个动作一次跑完，`insert` 那一步能直观看到「后面整体后移」；
- `str_methods` 演示 split → 处理 → join 的流水线，这是文本清洗最常见的套路；
- `dict_ops` 的词频统计是 dict 的招牌例题：`counts.get(word, 0) + 1` 一行就是全部核心；
- `slicing` 用「改切片不影响原列表」的事实证明切片产出的是新对象；
- `comprehension` 把两圈 for 循环各缩成一行，对照着读就知道推导式省掉了什么。

本目录所有脚本不写任何文件到磁盘（`.pyc` 缓存由解释器自行生成）。
