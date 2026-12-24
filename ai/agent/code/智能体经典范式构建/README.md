# 智能体经典范式构建 · 配套代码

基于 Node.js（ESM）实现的三种经典智能体范式：ReAct、Plan-and-Solve、Reflection。

## 目录结构

```
智能体经典范式构建/
├── package.json         # 依赖与脚本声明
├── package-lock.json    # 依赖锁文件
├── .env.example         # 配置模板
├── llm-client.js        # HelloAgentsLLM：兼容 OpenAI 接口的流式客户端
├── tools.js             # Search 工具 + ToolExecutor 工具注册/调度器
├── react.js             # ReAct：思考-行动-观察 循环
├── plan-and-solve.js    # Plan-and-Solve：先规划，后执行
└── reflection.js        # Reflection：执行-反思-优化 + 短期记忆 Memory
```

## 启动

依赖 Node.js 20.6+（内置 `fetch` 与 `--env-file`）。

复制配置模板并填写密钥：

```bash
cp .env.example .env
```

需要配置项：

- `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `MODEL_ID`：LLM 服务，可选 AIHubmix（`https://aihubmix.com/v1`，免费模型 `coding-glm-4.7-free`）或 ModelScope（`https://api-inference.modelscope.cn/v1/`）
- `TAVILY_API_KEY`：Tavily 搜索密钥，仅 ReAct 的 Search 工具用到

安装依赖并运行：

```bash
npm install
npm run react
npm run plan
npm run reflection
```

| 命令 | 对应范式 | 演示任务 |
| --- | --- | --- |
| `npm run react` | ReAct | 搜索并回答“华为最新的手机是哪一款？它的主要卖点是什么？” |
| `npm run plan` | Plan-and-Solve | 分步求解水果店三天苹果总销量应用题 |
| `npm run reflection` | Reflection | 生成求 1~n 素数函数并迭代优化到更优算法 |
