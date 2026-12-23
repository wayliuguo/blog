## 信任曲线

1. 第一阶段：全程紧盯，随时准备纠正（目前绝大多数人第一阶段）
2. 第二阶段：AI 自动验收，通过验证skill上交截图和录屏证据（/create-verification-skill），人力工作后移到看证据对不对
3. 第三阶段：AI 自行接单：问题进入=>AI 复现=>委派进行修复
4. 第四阶段：验收通过自行合并（/swarm），人工第二天来验证和改善环境

## 工作流规划

### 三阶段

- 前期规划
- 中期实现
- 后期验收
- 修正环境（复盘）

### 前期规划

- /how: 理解系统怎么运作
- /why：当初为什么这么实现
- /sharpen: 进行prompt 优化
  - 老手比做步骤
  - 看第一手资料
  - 专业工具实现+验证

### 中期实现

- /architect：设计架构
- /arena: 设计架构时交给各个agent 来实现比对，集结优点
- /tdd: 测试驱动

### 后期验收

- 思路：生成代码很快，卡点在于人工检查
  1. 提升pr 审核速度
     - 跑得通？
       - 以前AI改完需要人类打开App操作查看，原因是AI不知道App启动、功能操作、成功判断
       - /create-verification-skill ：让AI写出和真人一样操作检查App的SOP(标准工作流程)
       - 以后AI改完后按照SOP来执行验证跑得通
     - 影响面？
       - /blast-radius 标出pr的风险高低
       - 风险低扫一眼就过了，风险高如改到公共底层就需要小心review
     - 实现合理，代码质量？
       - 同一个AI 扮演资深专家挑毛病，换角色盲点还是一样
       - /interrogate 丢给不同的AI模型 去审
  2. 合并不需要人工审查且不出问题
     - 本质：去除合并前的人工确认但是确保系统不会乱来
     - /poteto-mode 全自动模式，自动合并；
     - 防止AI放水，铁律：写PR的AI不能核准自己的PR
     - 通过/swarm 呼叫独立裁判进行核准
- 人工
  - 不再一张一张的看，而是抽样检查
  - 如何快速指导需要抽样检查哪些和AI 卡关：
    - /show-me-your-work：边做边填记录表，记录：试过的方法、为什么改、怎么验证记录下来，且用另一个AI 来验证这个表

- 复盘：
  - 同样的错误重复发生，常规做法是在prompt 或 AGENTS.md 中加规定
  - /correct：优先通过环境的改造来确保错误不可能发生，例如：
    - 每一个实现只有一种标准写法让AI抄正确范本
    - 容易出事的老毛病写成Linter 检查规则
    - 接上CI 自动闸门
  - 最后才是考虑在 AGENTS.md 中增加

## Skill 整理

| 分类 Category | Skill | 使用场景例子 Example use case |
| --- | --- | --- |
| 入口与配置 Bootstrap | poteto-mode | 严谨工程任务的总入口：读任务、匹配 22 个 playbook 并按需串起其他 skill，适合修 bug、重构、性能和无人值守交付 |
|  | setup-pstack | 首次启用或调整各角色的模型与推理预算，写入默认规则覆盖 skill 内置配置 |
|  | poteto-help | 不确定该用哪个 skill、playbook 或 principle 时，描述任务让它帮忙选型 |
| 理解与规划 Understand | how | 改动前摸清子系统怎么运作、运行时流程、代码该放哪一层或哪个包 |
|  | why | 追查当初为什么这么设计、权衡与回归背景，用于旧代码和事故复盘 |
|  | architect | 动手前先定类型、函数签名和模块结构，避免直接写代码锁死形状 |
|  | sharpen | 把模糊需求改写成更深而非更大的 prompt，老手用来比步骤、看一手资料 |
|  | reframe | 给正在做的东西补上专业术语，借用相邻领域的词汇重述问题 |
|  | figure-it-out | 没有现成 playbook 适用时（大迁移、多阶段改造），设计可审计的假设验证流程 |
| 设计与实现 Build | arena | 让多个 agent 并行给出方案或实现，选一个底子再把其余优点嫁接进去 |
|  | tdd | 用户明确要求或 bug 有现成廉价测试目标时，先写失败测试再红-绿-重构 |
|  | typescript-best-practices | 读写 `.ts` / `.tsx` 时套用 TypeScript 最佳实践 |
|  | make-bot-ui | 做点击即通过 webhook 唤醒 Grok Bot 的自定义页面（sender key 留在服务端，经 Tailscale 暴露） |
| 验证与审查 Verify | create-verification-skill | 项目还没有像真人一样操作 App 的脚本时，生成按用户路径验收的验证 skill，交截图/录屏证据 |
|  | maintain-verification-skill | 代码变动后定期审计验证 skill 与功能地图，最多用一个 PR 修正已证实的偏差 |
|  | create-formal-verification-skill | 并发、重试、状态机、解析器等高风险处用模型检查或定理证明验证不变量 |
|  | maintain-formal-verification-skill | 合并或重构后核对形式化模型是否仍与代码一致，重跑并区分模型漂移与真实 bug |
|  | statechart | 用 TLA+/TLC 或 Lean 4 检查状态模型并画 Mermaid，输出最短反例路径或证明缺口 |
|  | benchmark-checklist | 报告提速或回归前审查基准是否可信：限流、参数、误差、重复性与是否真测到目标工作 |
|  | blast-radius | 小 diff 也不放心时，找出可能波及的其他模块，并用真实运行证明「为什么安全」 |
|  | interrogate | 跨模型对抗式审查设计或 PR，只保留能被运行证据坐实的发现 |
|  | no-comments | 调 Comment Sicko 做只读评论审查，修复已确认问题并把约束编码进结构 |
|  | no-prose | 审计给 agent 看的散乱文字，把能强制的规则改成代码/类型/lint/测试再盲测剪枝 |
| 并行与自治 Autonomy | swarm | 批量派发并行 worker 做覆盖、竞速、交叉核准，汇总成一份报告 |
|  | show-me-your-work | 长任务或无人值守时维护决策 TSV 日志（试过什么、为何改、证据、结果），供事后抽查 |
|  | automate-me | 从近期对话提炼个人工作习惯，生成或更新自己的 `-mode` skill |
| 沟通与记录 Communication | ketchup | 离开一会儿回来，用大白话和小图汇总本次会话变化，并列出等你拍板的事项 |
|  | ketchup-video | 同上，但用带字幕的短视频幻灯片呈现进度与待办 |
|  | recall | 开工或续接前，从聊天记录、现场与共享记录重建当前状态简报 |
|  | in-your-own-words | 让 agent 先用自己的话复述目标与要解决的问题，确认对齐 |
|  | bro | 把上一条消息用不含术语的大白话重说一遍 |
|  | teach | 串起 `how` 与 `why`，把某个子系统或改动讲到你真正理解 |
|  | technical-writing | 写文档、RFC、README、PR 描述或提交信息时按 Diátaxis 等分层规范 |
|  | unslop | 删掉文字里的 AI 腔，让回复和文档更像人写的 |
| 复盘与改进 Improve | correct | agent 反复犯同一错误时，按架构→类型→lint→测试→文档的顺序改造环境，并用历史错误验证检查真的会失败 |
|  | reflect | 从当前会话挖出可沉淀的经验，落到具体 skill 的修订上 |
| 原则 Principles | principle-foundational-thinking | 写逻辑前先选对核心类型与数据结构，让后续代码自然清晰 |
|  | principle-redesign-from-first-principles | 把新需求塞进旧设计时，回到第一性原理重审结构 |
|  | principle-exhaust-the-design-space | 无先例的 UI 交互或架构决策，先做 2–3 个竞争原型并排比较 |
|  | principle-experience-first | 产品、UX 或范围取舍时，宁少而精，优先用户体验而非实现便利 |
|  | principle-model-the-domain | 有状态逻辑、分支多或形状假设散落在多文件时，先把领域模型建对 |
|  | principle-attack-the-premise | 两个以上基于同一前提的修复都撞同一道闸门时，先直接验证前提 |
|  | principle-subtract-before-you-add | 新增或重构前先删死代码、冗余校验与桩引用 |
|  | principle-minimize-reader-load | 代码难追踪时减少层数与隐含状态，收掉单调用包装 |
|  | principle-laziness-protocol | 重构或评估 diff 时偏向删除，做最小改动，别加抽象层 |
|  | principle-type-system-discipline | 设计类型与签名时让非法状态不可表示，在边界解析外部数据 |
|  | principle-boundary-discipline | 校验与错误处理集中在 CLI、配置、网络等边界，业务逻辑保持纯函数 |
|  | principle-make-operations-idempotent | 命令、生命周期步骤会在崩溃与重试中重复跑时，保证收敛到同一终态 |
|  | principle-migrate-callers-then-delete-legacy-apis | 引入新内部 API 时，同波迁移调用方并删掉旧 API，不留兼容层 |
|  | principle-separate-before-serializing-shared-state | 多 actor 可能写同一文件、分支或状态对象时，先消除共享再谈串行化 |
|  | principle-prove-it-works | 宣布完成前用真实产物验证（跑功能、读实际值、看 diff），不靠「能编译」 |
|  | principle-fix-root-causes | 调试时追到系统第一次出错的地方修，别只给合法状态加护栏 |
|  | principle-sequence-verifiable-units | 多步批量改动拆成每个都可验证的小单元，逐段检查并排好提交顺序 |
|  | principle-test-behavior-not-implementation | 写测试只断言用户可观察到的行为，内部重构不应让测试失败 |
|  | principle-explain-the-number | 报告性能、吞吐、延迟或 eval 数字前，先说清是什么在限制它、有没有测错对象 |
|  | principle-guard-the-context-window | 上下文快满时把批量内容交给子 agent，主线程只留摘要 |
|  | principle-never-block-on-the-human | 可逆的改动别停下来问「要不要做 X」 |
|  | principle-encode-lessons-in-structure | 第二次写同一条提醒时，把它编码成 lint、元数据、运行时检查或脚本 |
|  | principle-outcome-oriented-execution | 有明确阶段边界的重写与迁移，收敛到目标架构，不留一次性兼容代码 |
|  | principle-build-the-lever | 任何非平凡工作都先造可复跑的工具（codemod、脚本、生成器、skill），而非手工重复 |

## 和Matt 对比

都是做开发自动化，但是力气花在不同的地方

### Matt

1. 核心重心：动工前的对齐和合并前的人类把关
2. 流程：人工发起=>grill-me => to-spec => implement => code review => pr => 人工确认

### pstack

1. 核心重心：处理极端数量的pr而设计，把人类介入压到最低，把最多资源放在实现后的自动验收
2. 流程：AI 能搞清楚（代码、验证脚本）就不停下来询问人类，写完之后交叉挑错验收，直接替代人类合并，人类在合并后进行抽查

### 适合的场景

- Matt
  - 0=>1 新功能
  - 想法模糊，要的只有自己知道
  - AI 跑测试没有用
  - 体现为：grill-me => to-spec
- pstack
  - 庞大的旧代码
  - 修bug、重构、效能
  - 旧功能不能坏
  - 体现为：/why、/arena、/swarm

### 互补使用

1. 理清需求，使用 matt (grill-me => to-spec)
2. 严格验证，（/tdd =>/interrogate => /swarm）

### 个人看法

1. 大多数人，按照 matt 在动工前对齐需求，合并前亲自看过证据，最稳健，中间可以边看边学成长
2. pstack，软件工厂的未来可能



## 落地建议步骤

1. 先不要直接装pstack skill 包，而是用一个AI 处理日常工作观察出错，记录下来纠错记录，能清楚讲出最常犯的三种错误即可进入下一步
2. 把纠正变为规则，写入AI每次都会读的说明文档（如CLAUDE.md）,优先使用hook自动拦截和系统检查，确保同一错误不再出现第二次
3. AI提交一定要附证据，直到只需要AI的证据就能验收，例如
   - 做网页，做好了截图给你看
   - 整理资料，列出核对哪几笔，怎么核对的
4. 并行两三个AI跑不相干的任务，用不同的AI进行实现和审查，自己确认没问题合并，如果能够顾得过来且大部分不用重做，可以进行下一阶段
5. 尝试睡前交代任务，但是停在合并之前，需要注意：
   - 清晰的完成条件，AI可以判断是否通过的标准，如不能是UI好看点
   - 设置好停止点，卡太久就停下来写出原因
6. 自动合并+自动处理问题