import { HelloAgentsLLM } from './llm-client.js'

// --- 1. 规划器 (Planner) 定义 ---
const PLANNER_PROMPT_TEMPLATE = `
你是一个顶级的AI规划专家。你的任务是将用户提出的复杂问题分解成一个由多个简单步骤组成的行动计划。
请确保计划中的每个步骤都是一个独立的、可执行的子任务，并且严格按照逻辑顺序排列。
你的输出必须是一个JSON数组，其中每个元素都是一个描述子任务的字符串。

问题: {question}

请严格按照以下格式输出你的计划,\`\`\`json与\`\`\`作为前后缀是必要的:
\`\`\`json
["步骤1", "步骤2", "步骤3", ...]
\`\`\`
`

class Planner {
    constructor(llmClient) {
        this.llmClient = llmClient
    }

    /** 根据用户问题生成一个行动计划。 */
    async plan(question) {
        const prompt = PLANNER_PROMPT_TEMPLATE.replace('{question}', question)
        const messages = [{ role: 'user', content: prompt }]

        console.log('--- 正在生成计划 ---')
        const responseText = (await this.llmClient.think(messages)) ?? ''
        console.log(`✅ 计划已生成:\n${responseText}`)

        try {
            // 找到```json 和```之间的内容
            const planStr = responseText.split('```json')[1].split('```')[0].trim()
            // 计划是 JSON 数组，用 JSON.parse 安全解析
            const plan = JSON.parse(planStr)
            return Array.isArray(plan) ? plan : []
        } catch (error) {
            console.log(`❌ 解析计划时出错: ${error.message}`)
            console.log(`原始响应: ${responseText}`)
            return []
        }
    }
}

// --- 2. 执行器 (Executor) 定义 ---
const EXECUTOR_PROMPT_TEMPLATE = `
你是一位顶级的AI执行专家。你的任务是严格按照给定的计划，一步步地解决问题。
你将收到原始问题、完整的计划、以及到目前为止已经完成的步骤和结果。
请你专注于解决“当前步骤”，并仅输出该步骤的最终答案，不要输出任何额外的解释或对话。

# 原始问题:
{question}

# 完整计划:
{plan}

# 历史步骤与结果:
{history}

# 当前步骤:
{current_step}

请仅输出针对“当前步骤”的回答:
`

class Executor {
    constructor(llmClient) {
        this.llmClient = llmClient
    }

    /** 根据计划，逐步执行并解决问题。 */
    async execute(question, plan) {
        let history = ''
        let finalAnswer = ''

        console.log('\n--- 正在执行计划 ---')
        for (let i = 0; i < plan.length; i++) {
            const step = plan[i]
            console.log(`\n-> 正在执行步骤 ${i + 1}/${plan.length}: ${step}`)

            const variables = {
                question,
                plan: plan.map((item, idx) => `${idx + 1}. ${item}`).join('\n'),
                history: history || '无',
                current_step: step
            }
            const prompt = EXECUTOR_PROMPT_TEMPLATE.replace(
                /\{(question|plan|history|current_step)\}/g,
                (_, key) => variables[key]
            )
            const messages = [{ role: 'user', content: prompt }]

            const responseText = (await this.llmClient.think(messages)) ?? ''

            // 更新历史记录，为下一步做准备
            history += `步骤 ${i + 1}: ${step}\n结果: ${responseText}\n\n`
            finalAnswer = responseText

            console.log(`✅ 步骤 ${i + 1} 已完成，结果: ${finalAnswer}`)
        }

        return finalAnswer
    }
}

// --- 3. 智能体 (Agent) 整合 ---
class PlanAndSolveAgent {
    constructor(llmClient) {
        this.llmClient = llmClient
        this.planner = new Planner(llmClient)
        this.executor = new Executor(llmClient)
    }

    /** 运行智能体的完整流程：先规划，后执行。 */
    async run(question) {
        console.log(`\n--- 开始处理问题 ---\n问题: ${question}`)

        // 1. 调用规划器生成计划
        const plan = await this.planner.plan(question)

        // 检查计划是否成功生成
        if (plan.length === 0) {
            console.log('\n--- 任务终止 --- \n无法生成有效的行动计划。')
            return
        }

        // 2. 调用执行器执行计划
        const finalAnswer = await this.executor.execute(question, plan)

        console.log(`\n--- 任务完成 ---\n最终答案: ${finalAnswer}`)
    }
}

try {
    const llmClient = new HelloAgentsLLM()
    const agent = new PlanAndSolveAgent(llmClient)
    const question =
        '一个水果店周一卖出了15个苹果。周二卖出的苹果数量是周一的两倍。周三卖出的数量比周二少了5个。请问这三天总共卖出了多少个苹果？'
    await agent.run(question)
} catch (error) {
    console.error(error.message)
    process.exit(1)
}
