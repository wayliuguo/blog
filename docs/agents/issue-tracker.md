# Issue 跟踪方式：本地 Markdown

本仓库的 issue 与 spec 均以 Markdown 文件形式存放在 `.scratch/` 目录下。

## 约定

- 一个特性一个目录：`.scratch/<feature-slug>/`
- 需求规格文件为 `.scratch/<feature-slug>/spec.md`
- 实现类的 issue 一票一文件：`.scratch/<feature-slug>/issues/<NN>-<slug>.md`，从 `01` 开始编号，禁止把所有票据合并到同一个文件
- Triage 状态记录在每个 issue 文件靠上的 `Status:` 行（角色字符串见 `triage-labels.md`）
- 评论与讨论记录追加到文件末尾的 `## Comments` 标题下

## 当技能要求「发布到 issue tracker」时

在 `.scratch/<feature-slug>/` 下创建新文件（目录不存在则先创建）。

## 当技能要求「获取对应票据」时

读取引用路径对应的文件。用户通常会直接给出路径或 issue 编号。

## Wayfinding 操作

供 `/wayfinder` 使用。**map** 是一个文件，每个 **子票据** 各占一个文件。

- **Map**：`.scratch/<effort>/map.md`（正文为 Notes / Decisions so far / Fog）。
- **子票据**：`.scratch/<effort>/issues/NN-<slug>.md`，从 `01` 开始编号，正文写问题。`Type:` 行记录票据类型（`research`/`prototype`/`grilling`/`task`）；`Status:` 行记录 `claimed`/`resolved`。
- **阻塞**：靠上位置写一行 `Blocked by: NN, NN`。所列文件全部 `resolved` 时，该票据解除阻塞。
- **Frontier（前沿）**：扫描 `.scratch/<effort>/issues/`，取未关闭、未阻塞、未被认领的文件；编号最小者优先。
- **认领**：动手前先写入 `Status: claimed` 并保存。
- **解决**：在 `## Answer` 标题下追写答案，置 `Status: resolved`，再在 `map.md` 的 `## Decisions so far` 标题下补一条结论指针（要点 + 链接）。
