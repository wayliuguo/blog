## 核心工作流

1. grill-me
   - 顺着决策树追问
   - 无情挖出你的盲点
   - 每一题附上建议选项
2. to-spec
   - 把前置的共识转为规格书
   - 禁止spec 出现代码，因为spec 永远跟不上代码变动
   - 只专注解决什么问题
3. to-tickets
   - 拆解为具体待办任务，按照使用者的方式（功能方式：如注册登录、加入购物车）
   - AI 规划任务习惯以架构为维度，过程无法测试（如先数据库=>后端逻辑=>前端界面，错误到前端界面才发现）
4. implement
   - 根据待办任务进行代码实现
   - 自动用TDD 方式引导开发，然后用 code-review
   - TDD 方式：避免AI 为了适配写错的逻辑而写一个错误的测试用例，造成bug 遗漏
5. code-review
   - 开启一个全新 session 来做 code review（保持最干净、避免之前的记忆干扰）
   - 其把烂code 现象写成具体的检查清单



## Skill 整理

| 分类 Category | Skill | 使用场景例子 Example use case |
| --- | --- | --- |
| 工程 Engineering | ask-matt | 用来确认适合用哪种技能 |
|  | setup-matt-pocock-skills | 新仓库首次启用这套工程 skill，一次性配置 issue tracker、分诊标签和领域文档目录 |
|  | grill-with-docs | 设计新计费模型，被连续追问边界条件，同时把术语沉淀进 `GLOSSARY.md` 和 ADR |
|  | triage | 收到含糊的用户 issue 或外部 PR，按分诊角色状态机分类、验证并写成 agent 可执行 brief |
|  | improve-codebase-architecture | 想找出老代码库里接口过宽、实现外泄的模块，先看可视化 HTML 报告再挑一个深挖 |
|  | to-spec | 跟产品聊完一轮需求，不再访谈，直接把对话总结成 spec 发布到 issue tracker |
|  | to-tickets | 手上有一份 spec，把它拆成带阻塞依赖的 tracer-bullet ticket 图 |
|  | implement | 认领一个 ticket 后按任务实现，在约定接缝驱动 TDD、提交前跑 `code-review` |
|  | implement-spec | 一份 spec 已拆成多个独立 ticket，在单条集成分支上并发跑实现子 agent |
|  | wayfinder | 要做跨多会话的大改造（如整体迁移框架），先铺一张决策 ticket 地图逐个消解 |
|  | retro | 一轮编码会话结束后，复盘导航、自动检查、steering 文件等环境短板并按严重度排序 |
|  | prototype | 拿不准新的状态机或交互是否顺手，先做一份可分享的单文件 HTML 原型验证 |
|  | diagnosing-bugs | 线上偶发 500 或某接口突然变慢，先建立稳定复现的红灯回路，再最小化、插桩、修复、补回归测试 |
|  | research | 要查清某个库的最新 API 或规范细节，委派后台 agent 基于一手资料产出带引用的 Markdown |
|  | tdd | 给订单折扣写新功能或修回归 bug，先写失败测试再红-绿-重构逐层切分 |
|  | domain-modeling | 团队对「账户」和「客户」各说各话，用场景压测定义并当场更新 `GLOSSARY.md` 与 ADR |
|  | codebase-design | 设计新模块接口时，决定接缝放哪、实现怎么藏起来才便于测试和 AI 导航 |
|  | code-review | PR 合入前，从「规范/坏味道」与「是否符合原始 spec」两轴并行审查某 commit 之后的 diff |
|  | pr | 写完代码要提 PR，用最小可视化摘要、前后效果证据、单向/双向门与影响面评估组织描述 |
|  | wizard | 部署时需要人自己去云控制台拿密钥、配 CI secret，生成交互式 bash 向导逐步带他做完 |
| 生产力 Productivity | grill-me | 方案自认为差不多了，要求被反复追问到每个分支（异常、回滚、边界）都有答案 |
|  | handoff | 会话上下文快满或要换 agent 接手，把当前进展压缩成交接文档 |
|  | teach | 想跨几次会话系统学一个概念，以当前目录作为有状态的教学工作区 |
|  | to-questionnaire | 架构选型需要业务方拍板，把无法自己回答的决策转成给对方填的 Markdown 问卷 |
|  | wait-what | 给 agent 的某条指令被理解歪了，让它用 `GLOSSARY.md` 的词汇重新通俗表达一遍 |
|  | grilling | 模型在讨论计划或决策时主动触发的连续追问，把设计树分支压到底 |
|  | writing-for-agents | 新建或修改 skill、`AGENTS.md`/`CLAUDE.md`，按两种负载和 no-op 裁剪规则写；skill 专属机制读 `SKILL-MECHANICS.md` |
| 进行中 In Progress | loop-me | 想把反复手工做的某工作流沉淀成可执行 spec，在当前目录跨会话自我追问 |
|  | writing-beats | 已有一堆素材，按「选一个起点 beat、只写它、再转向下一个」的方式组织文章 |
|  | writing-fragments | 平时零散想到的观点，通过访谈挖出来追加到同一份素材文档 |
|  | writing-shape | 把素材 Markdown 逐段塑形成文章，每段先论证用哪种体裁和结构 |
|  | claude-handoff | 要把当前对话交给一个全新的后台 agent 立刻接着干（`claude --bg`） |
|  | setup-ts-deep-modules | 给 TypeScript 仓库接入 dependency-cruiser，强制各包只能通过入口文件访问 |
|  | software-factory | 设计「软件工厂」时统一描述它跑哪些任务、接哪些服务，配合 grilling 使用 |
|  | ea | 把杂事随手丢给它，它自己记住学到的东西，不用你管理它的上下文 |
|  | perfect-docs | 重写或审计一个库的文档站，保证 quick start / Learn / Guides / Reference 结构、每个导出和示例都对得上源码 |
| 杂项 Misc | git-guardrails-claude-code | 怕编码 agent 误跑 `push --force`、`reset --hard`、`clean`，配 Claude Code hooks 在执行前拦截 |
|  | migrate-to-shoehorn | 测试里大量用 `as` 造不完整假数据，批量迁移到 `@total-typescript/shoehorn` |
|  | scaffold-exercises | 给课程新开一节练习，生成 section/problem/solution/explainer 目录骨架且能通过 lint |

## 和superpowers 对比

- superpowers：理清目标=>写规格=>写计划=>拆任务=>设计=>写测试=>实现=>审查=>收尾
- mattpocok：
  - 模型强大了，不需要强行走完这些步骤这种重度的防呆机制
  - 设计哲学：极简主义和模块化，一个skill 只解决一个问题

## 思考

如何在AI 时代，如何用自己积累的思维、语言去真正驾驭AI



