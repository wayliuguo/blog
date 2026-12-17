# 分支结构

《分支结构》配套试验工程：if 与 if-else 的分工、elif 的命中顺序、真值判定、match/case 按值分发。

## 结构

```
├── pyproject.toml              工程声明：无第三方依赖、四个入口点
└── src/demos/
    ├── __init__.py             包标识
    ├── branch_basic.py         uv run branch-basic：if 单分支与 if-else
    ├── branch_multi.py         uv run branch-multi：elif 成绩等级、顺序写反的对照
    ├── truthy.py               uv run truthy：'' 、0、[]、None 在 if 里都是假
    └── match.py                uv run match：match/case 分类 HTTP 状态码
```

## 环境要求

- Python 3.12+，用 uv 管理（`uv python install 3.12`）
- 无第三方依赖，首次 `uv run` 会自动建好 `.venv/`

## 运行与预期输出

| 脚本 | 命令 | 预期输出要点 |
| --- | --- | --- |
| 奇偶分支 | `uv run branch-basic` | 85 分及格只走单分支；8 是偶数、7 是奇数，if-else 两条路必走一条 |
| 成绩等级 | `uv run branch-multi` | 95→优、88→良、73→及格、59→不及格；把 `>= 60` 挪到最上面后 95 分也判成及格 |
| 真值判定 | `uv run truthy` | `''`、`0`、`[]`、`None` 的 `bool` 都是 `False`；`not items` 与 `len(items) == 0` 结果一致 |
| match 分发 | `uv run match` | 418 落到 `case _` 兜底；match 与 if/elif 两种写法对同一组状态码给出一致结果 |

## 为什么值得跑一遍

- `branch-basic` 用同一份奇偶判断展示单分支与 if-else 的差别：前者「条件不成立什么都不做」，后者两条路必走一条；
- `branch-multi` 先跑正确顺序再跑顺序写反的版本，95 分被判成及格，一眼看出 elif 是从上往下命中即停；
- `truthy` 把 `''`、`0`、`[]`、`None` 逐个喂给 `bool()`，对照出 `not items` 比 `len(items) == 0` 更直接；
- `match` 同一份状态码分类写两遍（match 与 if/elif），结果一致——它不是新逻辑，是写法更整齐的分发。

本目录所有脚本不写任何文件到磁盘（`.pyc` 缓存由解释器自行生成）。
