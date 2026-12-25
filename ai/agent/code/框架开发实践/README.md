# 框架开发实践 · 配套代码

四个框架案例的配套实现：AutoGen、AgentScope、CAMEL 使用官方 Python 框架，LangGraph 使用官方 Node.js 包。

## 实现说明

| 框架 | 实现语言 | 依赖 |
| --- | --- | --- |
| AutoGen | Python | `autogen-agentchat==0.7.4`、`autogen-ext[openai]==0.7.4` |
| AgentScope | Python | `agentscope==1.0.2` |
| CAMEL | Python | `camel-ai==0.2.75` |
| LangGraph | Node.js（ESM） | `@langchain/langgraph`、`@langchain/core` |

AutoGen、AgentScope、CAMEL 暂无官方 Node.js 版本，因此直接使用官方 Python 框架；LangGraph 有官方 JS/TS 版本，使用 `@langchain/langgraph`，状态定义使用 `Annotation.Root`，检查点使用 `MemorySaver`。

## 目录结构

```
框架开发实践/
├── package.json                  # Node 依赖与脚本（LangGraph）
├── package-lock.json             # 依赖锁文件
├── .env.example                  # 配置模板
├── llm-client.js                 # HelloAgentsLLM：兼容 OpenAI 接口的流式客户端
├── langgraph-assistant.js        # LangGraph：三步问答助手（理解→搜索→回答）
└── python/
    ├── requirements.txt          # Python 依赖
    ├── config.py                 # 共享配置：从 .env 读取模型配置
    ├── autogen_team.py           # AutoGen：软件开发团队
    ├── agentscope_werewolf.py    # AgentScope：三国狼人杀
    ├── agentscope_models.py      # 结构化输出模型（Pydantic）
    ├── agentscope_prompts.py     # 角色提示词
    └── camel_ebook.py            # CAMEL：AI 科普电子书
```

## 启动

复制配置模板并填写密钥：

```bash
cp .env.example .env
```

需要配置项：

- `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `MODEL_ID`：OpenAI 兼容的 LLM 服务，可选 AIHubmix（`https://aihubmix.com/v1`，免费模型 `coding-glm-4.7-free`）或 ModelScope（`https://api-inference.modelscope.cn/v1/`）
- `TAVILY_API_KEY`：Tavily 搜索密钥，仅 LangGraph 问答助手用到

### Python 示例（Python 3.10+）

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r python/requirements.txt

python python/autogen_team.py
python python/agentscope_werewolf.py
python python/camel_ebook.py
```

### Node 示例（Node.js 20.6+）

```bash
npm install
npm run langgraph
```

| 命令 | 框架 | 演示任务 | 交互说明 |
| --- | --- | --- | --- |
| `python python/autogen_team.py` | AutoGen | 软件开发团队协作开发比特币价格应用 | 轮到 `UserProxy` 时需输入反馈，输入 `TERMINATE` 结束 |
| `python python/agentscope_werewolf.py` | AgentScope | 6 人局三国狼人杀 | 自动运行，直到分出胜负或达到最大轮数 |
| `python python/camel_ebook.py` | CAMEL | 作家 × 心理学家协作创作拖延症科普电子书 | 自动运行，出现 `<CAMEL_TASK_DONE>` 或达到 30 轮结束 |
| `npm run langgraph` | LangGraph | 理解 → 搜索 → 回答的三步问答助手 | 交互式提问，输入 `quit` 退出 |

## 运行提示

- 四个脚本共用 `.env` 中的 `OPENAI_API_KEY`、`OPENAI_BASE_URL`、`MODEL_ID` 配置；`TAVILY_API_KEY` 仅 LangGraph 示例使用。
- Python 示例统一使用兼容 OpenAI 接口的模型：AgentScope 使用 `OpenAIChatModel`，CAMEL 使用 `OPENAI_COMPATIBLE_MODEL`，AutoGen 使用 `OpenAIChatCompletionClient` 并通过 `model_info` 声明模型能力。
- 结构化输出（狼人杀）遇到非法格式时会按容错逻辑回退：无效投票视为弃票，无效击杀目标随机选择，单个智能体异常不会中断游戏。
