import { HelloAgentsLLM } from './llm-client.js'
import { SEARCH_DESCRIPTION, ToolExecutor, search } from './tools.js'

// ReAct 提示词模板
const REACT_PROMPT_TEMPLATE = `
请注意，你是一个有能力调用外部工具的智能助手。

可用工具如下:
{tools}

请严格按照以下格式进行回应:

Thought: 你的思考过程，用于分析问题、拆解任务和规划下一步行动。
Action: 你决定采取的行动，必须是以下格式之一:
- \`tool_name[tool_input]\`: 调用一个可用工具。
- \`Finish[最终答案]\`: 当你认为已经获得最终答案时。
- 当你收集到足够的信息，能够回答用户的最终问题时，你必须在 Action: 字段后使用 Finish[最终答案] 来输出最终答案。

现在，请开始解决以下问题:
Question: {question}
History: {history}
`

/** 一个能够调用外部工具的 ReAct 智能体。 */
class ReActAgent {
    constructor(llmClient, toolExecutor, maxSteps = 5) {
        this.llmClient = llmClient
        this.toolExecutor = toolExecutor
        this.maxSteps = maxSteps
        this.history = []
    }

    /** 运行 ReAct 智能体来回答一个问题。 */
    async run(question) {
        this.history = []
        let currentStep = 0

        while (currentStep < this.maxSteps) {
            currentStep += 1
            console.log(`\n--- 第 ${currentStep} 步 ---`)

            // 1. 格式化提示词
            const toolsDesc = this.toolExecutor.getAvailableTools()
            const historyStr = this.history.join('\n')
            const prompt = REACT_PROMPT_TEMPLATE.replace('{tools}', toolsDesc)
                .replace('{question}', question)
                .replace('{history}', historyStr)

            // 2. 调用 LLM 进行思考
            const messages = [{ role: 'user', content: prompt }]
            const responseText = await this.llmClient.think(messages)
            if (!responseText) {
                console.log('错误：LLM未能返回有效响应。')
                break
            }

            // 3. 解析 LLM 的输出
            const { thought, action } = this._parseOutput(responseText)
            if (thought) {
                console.log(`🤔 思考: ${thought}`)
            }
            if (!action) {
                console.log('警告：未能解析出有效的Action，流程终止。')
                break
            }

            // 4. 执行 Action
            if (action.startsWith('Finish')) {
                // 如果是 Finish 指令，提取最终答案并结束
                const finalAnswer = this._parseActionInput(action)
                console.log(`🎉 最终答案: ${finalAnswer}`)
                return finalAnswer
            }

            const { toolName, toolInput } = this._parseAction(action)
            if (!toolName || !toolInput) {
                this.history.push('Observation: 无效的Action格式，请检查。')
                continue
            }

            console.log(`🎬 行动: ${toolName}[${toolInput}]`)
            const toolFunction = this.toolExecutor.getTool(toolName)
            const observation = toolFunction ? await toolFunction(toolInput) : `错误：未找到名为 '${toolName}' 的工具。`

            // 5. 观测结果的整合
            console.log(`👀 观察: ${observation}`)
            this.history.push(`Action: ${action}`)
            this.history.push(`Observation: ${observation}`)
        }

        console.log('已达到最大步数，流程终止。')
        return null
    }

    /** 解析 LLM 的输出，提取 Thought 和 Action。 */
    _parseOutput(text) {
        // Thought: 匹配到 Action: 或文本末尾
        const thoughtMatch = text.match(/Thought:\s*([\s\S]*?)(?=\nAction:|$)/)
        // Action: 匹配到文本末尾
        const actionMatch = text.match(/Action:\s*([\s\S]*?)$/)
        const thought = thoughtMatch ? thoughtMatch[1].trim() : null
        const action = actionMatch ? actionMatch[1].trim() : null
        return { thought, action }
    }

    /** 解析 Action 字符串，提取工具名称和输入。 */
    _parseAction(actionText) {
        const match = actionText.match(/(\w+)\[([\s\S]*)\]/)
        if (match) {
            return { toolName: match[1], toolInput: match[2] }
        }
        return { toolName: null, toolInput: null }
    }

    /** 提取 Finish[...] / tool[...] 括号内的文本。 */
    _parseActionInput(actionText) {
        const match = actionText.match(/\w+\[([\s\S]*)\]/)
        return match ? match[1] : ''
    }
}

try {
    const llm = new HelloAgentsLLM()
    const toolExecutor = new ToolExecutor()
    toolExecutor.registerTool('Search', SEARCH_DESCRIPTION, search)

    const agent = new ReActAgent(llm, toolExecutor)
    const question = '华为最新的手机是哪一款？它的主要卖点是什么？'
    await agent.run(question)
} catch (error) {
    console.error(error.message)
    process.exit(1)
}
