# 领域文档

说明工程类技能在探索代码库时，应如何消费本仓库的领域文档。

## 探索之前先读这些

- 仓库根目录的 **`GLOSSARY.md`**，或
- 若存在根目录的 **`GLOSSARY-MAP.md`**：它指向每个上下文各自的 `GLOSSARY.md`，读取与当前主题相关的那些。
- **`docs/adr/`**：阅读涉及即将改动区域的 ADR。多上下文仓库还需检查 `src/<context>/docs/adr/` 中的上下文级决策。

如果这些文件不存在，**静默继续**：不要点出缺失，也不要建议提前创建。`/domain-modeling` 技能（通过 `/grill-with-docs` 和 `/improve-codebase-architecture` 触达）会在术语或决策真正确定时按需懒创建。

## 文件结构

单上下文仓库（绝大多数仓库）：

```
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0001-event-sourced-orders.md
│   └── 0002-postgres-for-write-model.md
└── src/
```

多上下文仓库（根目录存在 `GLOSSARY-MAP.md`）：

```
/
├── GLOSSARY-MAP.md
├── docs/adr/                          ← 系统级决策
└── src/
    ├── ordering/
    │   ├── GLOSSARY.md
    │   └── docs/adr/                  ← 上下文级决策
    └── billing/
        ├── GLOSSARY.md
        └── docs/adr/
```

## 使用词汇表中的术语

当输出中需要指代某个领域概念（issue 标题、重构提案、假设、测试名等）时，使用 `GLOSSARY.md` 中定义的术语，不要漂移到词汇表明确避免的同义词。

如果需要的概念尚未出现在词汇表中，这是一个信号：要么你在发明项目并不使用的语言（重新斟酌），要么确实存在空白（记下来交给 `/domain-modeling`）。

## 标出 ADR 冲突

如果输出与既有 ADR 相矛盾，显式指出，而不是悄悄覆盖：

> _与 ADR-0007（event-sourced orders）冲突，但值得重新讨论，因为……_
