# 初识智能体 · 配套代码

基于 Node.js（ESM）的最小 ReAct 智能体（智能旅行助手）。

## 目录结构

```
初识智能体/
├── package.json        # 依赖与启动脚本声明
├── package-lock.json   # 依赖锁文件
├── .env.example        # 配置模板
├── main.js             # 指令模板 + LLM 客户端 + 配置 + 行动循环
└── tools.js            # getWeather / getAttraction 两个工具
```

## 脚本清单

| 入口 | 作用 |
|:---|:---|
| `main.js` | 读取 `.env` → 装配工具与 LLM → 运行完整旅行助手循环 |

## 启动

依赖 Node.js 20.6+（内置 `fetch` 与 `--env-file`）。

复制配置模板并填写密钥：

```bash
cp .env.example .env
```

需要配置项：

- `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `MODEL_ID`：LLM 服务，可选 AIHubmix（`https://aihubmix.com/v1`，免费模型 `coding-glm-4.7-free`）或 ModelScope（`https://api-inference.modelscope.cn/v1/`）
- `TAVILY_API_KEY`：Tavily 搜索密钥，在 tavily.com 注册后获取
- 天气查询走 wttr.in，免费、无需密钥

安装依赖并运行：

```bash
npm install
npm start
```

成功运行时会看到三轮循环：`get_weather(city="北京")` → `get_attraction(city="北京", weather="Sunny")` → `Finish[...]`。
