import OpenAI from 'openai'

import { getAttraction, getWeather } from './tools.js'

const AGENT_SYSTEM_PROMPT = `
你是一个智能旅行助手。你的任务是分析用户的请求，并使用可用工具一步步地解决问题。

# 可用工具:
- \`get_weather(city: str)\`: 查询指定城市的实时天气。
- \`get_attraction(city: str, weather: str)\`: 根据城市和天气搜索推荐的旅游景点。

# 输出格式要求:
你的每次回复必须严格遵循以下格式，包含一对Thought和Action：

Thought: [你的思考过程和下一步计划]
Action: [你要执行的具体行动]

Action的格式必须是以下之一：
1. 调用工具：function_name(arg_name="arg_value")
2. 结束任务：Finish[最终答案]

# 重要提示:
- 每次只输出一对Thought-Action
- Action必须在同一行，不要换行
- 当收集到足够信息可以回答用户问题时，必须使用 Action: Finish[最终答案] 格式结束

请开始吧！
`

class OpenAICompatibleClient {
    /** 一个用于调用任何兼容 OpenAI 接口的 LLM 服务的客户端。 */
    constructor(model, apiKey, baseUrl) {
        this.model = model
        this.client = new OpenAI({ apiKey, baseURL: baseUrl })
    }

    /** 调用 LLM API 来生成回应。 */
    async generate(prompt, systemPrompt) {
        console.log('正在调用大语言模型...')
        try {
            const messages = [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: prompt }
            ]
            const response = await this.client.chat.completions.create({
                model: this.model,
                messages,
                stream: false
            })
            const answer = response.choices[0].message.content
            console.log('大语言模型响应成功。')
            return answer
        } catch (error) {
            console.log(`调用 LLM API 时发生错误: ${error.message}`)
            return '错误：调用语言模型服务时出错。'
        }
    }
}

async function main() {
    const apiKey = process.env.OPENAI_API_KEY ?? ''
    const baseUrl = process.env.OPENAI_BASE_URL ?? ''
    const modelId = process.env.MODEL_ID ?? ''
    const tavilyKey = process.env.TAVILY_API_KEY ?? ''

    const requiredEnv = {
        OPENAI_API_KEY: apiKey,
        OPENAI_BASE_URL: baseUrl,
        MODEL_ID: modelId,
        TAVILY_API_KEY: tavilyKey
    }
    const missing = Object.keys(requiredEnv).filter(name => !requiredEnv[name])
    if (missing.length > 0) {
        throw new Error(`缺少环境变量：${missing.join(', ')}，请检查 .env 文件`)
    }

    const llm = new OpenAICompatibleClient(modelId, apiKey, baseUrl)

    // 工具字典：景点工具的密钥由 .env 配置注入
    const tools = {
        get_weather: ({ city }) => getWeather(city),
        get_attraction: ({ city, weather }) => getAttraction(city, weather, tavilyKey)
    }

    const userPrompt = '你好，请帮我查询一下今天北京的天气，然后根据天气推荐一个合适的旅游景点。'
    const promptHistory = [`用户请求: ${userPrompt}`]
    console.log(`用户输入: ${userPrompt}\n${'='.repeat(40)}`)

    for (let i = 0; i < 5; i++) {
        console.log(`--- 循环 ${i + 1} ---\n`)

        const fullPrompt = promptHistory.join('\n')
        let llmOutput = await llm.generate(fullPrompt, AGENT_SYSTEM_PROMPT)

        // 模型可能输出多余的 Thought-Action，只保留第一对
        const match = llmOutput.match(/(Thought:[\s\S]*?Action:[\s\S]*?)(?=\n\s*(?:Thought:|Action:|Observation:)|$)/)
        if (match) {
            const truncated = match[1].trim()
            if (truncated !== llmOutput.trim()) {
                llmOutput = truncated
                console.log('已截断多余的 Thought-Action 对')
            }
        }
        console.log(`模型输出:\n${llmOutput}\n`)
        promptHistory.push(llmOutput)

        const actionMatch = llmOutput.match(/Action: ([\s\S]*)/)
        if (!actionMatch) {
            const observation =
                '错误: 未能解析到 Action 字段。' + "请确保你的回复严格遵循 'Thought: ... Action: ...' 的格式。"
            promptHistory.push(`Observation: ${observation}`)
            console.log(`Observation: ${observation}\n${'='.repeat(40)}`)
            continue
        }

        const actionStr = actionMatch[1].trim()

        if (actionStr.startsWith('Finish')) {
            const finalAnswer = actionStr.match(/Finish\[([\s\S]*)\]/)[1]
            console.log(`任务完成，最终答案: ${finalAnswer}`)
            break
        }

        const toolName = actionStr.match(/(\w+)\(/)[1]
        const argsStr = actionStr.match(/\((.*)\)/)[1]
        const kwargs = Object.fromEntries([...argsStr.matchAll(/(\w+)="([^"]*)"/g)].map(m => [m[1], m[2]]))

        const observation = tools[toolName] ? await tools[toolName](kwargs) : `错误：未定义的工具 '${toolName}'`

        promptHistory.push(`Observation: ${observation}`)
        console.log(`Observation: ${observation}\n${'='.repeat(40)}`)
    }
}

main().catch(error => {
    console.error(error.message)
    process.exit(1)
})
