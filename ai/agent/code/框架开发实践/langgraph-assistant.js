import { createInterface } from 'node:readline/promises'
import { stdin as input, stdout as output } from 'node:process'
import { Annotation, END, MemorySaver, START, StateGraph } from '@langchain/langgraph'
import { AIMessage, HumanMessage } from '@langchain/core/messages'
import { tavily } from '@tavily/core'
import { HelloAgentsLLM } from './llm-client.js'

// ---------------------------------------------------------------------------
// LangGraph（Node 官方包）：状态 + 节点 + 边 构建「理解 → 搜索 → 回答」工作流
// ---------------------------------------------------------------------------

/** 全局状态：在图的每个节点之间传递的共享数据结构。 */
const SearchState = Annotation.Root({
    messages: Annotation({
        reducer: (left, right) => left.concat(Array.isArray(right) ? right : [right]),
        default: () => []
    }),
    user_query: Annotation({ reducer: (_, right) => right ?? '', default: () => '' }),
    search_query: Annotation({ reducer: (_, right) => right ?? '', default: () => '' }),
    search_results: Annotation({ reducer: (_, right) => right ?? '', default: () => '' }),
    final_answer: Annotation({ reducer: (_, right) => right ?? '', default: () => '' }),
    step: Annotation({ reducer: (_, right) => right ?? '', default: () => 'start' })
})

const llm = new HelloAgentsLLM()

function getTavilyClient() {
    const apiKey = process.env.TAVILY_API_KEY
    if (!apiKey) {
        throw new Error('请在 .env 文件中配置 TAVILY_API_KEY')
    }
    return tavily({ apiKey })
}

const tavilyClient = getTavilyClient()

/** 取出消息列表中最新的一条用户消息文本。 */
function getLatestHumanContent(messages) {
    for (let i = messages.length - 1; i >= 0; i--) {
        const msg = messages[i]
        if (msg instanceof HumanMessage || msg?.getType?.() === 'human') {
            return typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content)
        }
    }
    return ''
}

/** 步骤 1：理解用户查询并生成搜索关键词。 */
async function understandQueryNode(state) {
    const userMessage = getLatestHumanContent(state.messages)

    const understandPrompt = `分析用户的查询："${userMessage}"
请完成两个任务：
1. 简洁总结用户想要了解什么
2. 生成最适合搜索引擎的关键词（中英文均可，要精准）

格式：
理解：[用户需求总结]
搜索词：[最佳搜索关键词]`

    const responseText = (await llm.think([{ role: 'system', content: understandPrompt }], 0.7, { echo: false })) ?? ''

    // 解析 LLM 的输出，提取搜索关键词
    let searchQuery = userMessage // 默认使用原始查询
    if (responseText.includes('搜索词：')) {
        searchQuery = responseText.split('搜索词：')[1].trim()
    } else if (responseText.includes('搜索关键词：')) {
        searchQuery = responseText.split('搜索关键词：')[1].trim()
    }

    return {
        user_query: responseText,
        search_query: searchQuery,
        step: 'understood',
        messages: [new AIMessage(`我理解您的需求：${responseText}`)]
    }
}

/** 步骤 2：使用 Tavily API 进行真实搜索。 */
async function tavilySearchNode(state) {
    const searchQuery = state.search_query
    try {
        console.log(`🔍 正在搜索: ${searchQuery}`)
        const response = await tavilyClient.search(searchQuery, {
            searchDepth: 'basic',
            includeAnswer: true,
            includeRawContent: false,
            maxResults: 5
        })

        let searchResults = ''
        if (response.answer) {
            searchResults += `综合答案：\n${response.answer}\n\n`
        }
        if (response.results?.length) {
            searchResults += '相关信息：\n'
            response.results.slice(0, 3).forEach((result, index) => {
                searchResults += `${index + 1}. ${result.title ?? ''}\n${result.content ?? ''}\n来源：${
                    result.url ?? ''
                }\n\n`
            })
        }
        if (!searchResults) {
            searchResults = '抱歉，没有找到相关信息。'
        }

        return {
            search_results: searchResults,
            step: 'searched',
            messages: [new AIMessage('✅ 搜索完成！找到了相关信息，正在为您整理答案...')]
        }
    } catch (error) {
        console.log(`❌ 搜索时发生错误: ${error.message}`)
        return {
            search_results: `搜索失败：${error.message}`,
            step: 'search_failed',
            messages: [new AIMessage('❌ 搜索遇到问题，我将基于已有知识为您回答')]
        }
    }
}

/** 步骤 3：基于搜索结果生成最终答案（搜索失败时回退到模型自身知识）。 */
async function generateAnswerNode(state) {
    let prompt
    if (state.step === 'search_failed') {
        prompt = `搜索API暂时不可用，请基于您的知识回答用户的问题：

用户问题：${state.user_query}

请提供一个有用的回答，并说明这是基于已有知识的回答。`
    } else {
        prompt = `基于以下搜索结果为用户提供完整、准确的答案：

用户问题：${state.user_query}

搜索结果：
${state.search_results}

要求：
1. 综合搜索结果，提供准确、有用的回答
2. 引用重要信息的来源
3. 回答要结构清晰、易于理解
4. 如果搜索结果不够完整，请说明并提供补充建议`
    }

    const answer =
        (await llm.think([{ role: 'system', content: prompt }], 0.7, { echo: false })) ?? '抱歉，暂时无法生成回答。'

    return {
        final_answer: answer,
        step: 'completed',
        messages: [new AIMessage(answer)]
    }
}

/** 构建搜索助手工作流。 */
function createSearchAssistant() {
    const workflow = new StateGraph(SearchState)

    workflow.addNode('understand', understandQueryNode)
    workflow.addNode('search', tavilySearchNode)
    workflow.addNode('answer', generateAnswerNode)

    // 线性流程：understand -> search -> answer
    workflow.addEdge(START, 'understand')
    workflow.addEdge('understand', 'search')
    workflow.addEdge('search', 'answer')
    workflow.addEdge('answer', END)

    // 使用检查点记忆，支持持续交互
    const memory = new MemorySaver()
    return workflow.compile({ checkpointer: memory })
}

async function main() {
    const app = createSearchAssistant()

    console.log('🔍 智能搜索助手启动！')
    console.log('我会使用Tavily API为您搜索最新、最准确的信息')
    console.log('支持各种问题：新闻、技术、知识问答等')
    console.log("(输入 'quit' 退出)\n")

    const rl = createInterface({ input, output })
    let closed = false
    rl.once('close', () => {
        closed = true
    })
    let sessionCount = 0
    try {
        while (true) {
            if (closed) {
                break
            }
            let userInput
            try {
                userInput = (await rl.question('🤔 您想了解什么: ')).trim()
            } catch (error) {
                if (closed) {
                    break
                }
                throw error
            }

            if (['quit', 'q', '退出', 'exit'].includes(userInput.toLowerCase())) {
                console.log('感谢使用！再见！👋')
                break
            }
            if (!userInput) {
                continue
            }

            sessionCount += 1
            const config = { configurable: { thread_id: `search-session-${sessionCount}` } }
            const initialState = {
                messages: [new HumanMessage(userInput)],
                user_query: '',
                search_query: '',
                search_results: '',
                final_answer: '',
                step: 'start'
            }

            try {
                console.log('\n' + '='.repeat(60))
                const stream = await app.stream(initialState, config)
                for await (const update of stream) {
                    for (const [nodeName, nodeOutput] of Object.entries(update)) {
                        const messages = nodeOutput?.messages
                        if (!messages?.length) {
                            continue
                        }
                        const latest = messages[messages.length - 1]
                        if (!(latest instanceof AIMessage || latest?.getType?.() === 'ai')) {
                            continue
                        }
                        if (nodeName === 'understand') {
                            console.log(`🧠 理解阶段: ${latest.content}`)
                        } else if (nodeName === 'search') {
                            console.log(`🔍 搜索阶段: ${latest.content}`)
                        } else if (nodeName === 'answer') {
                            console.log(`\n💡 最终回答:\n${latest.content}`)
                        }
                    }
                }
                console.log('\n' + '='.repeat(60) + '\n')
            } catch (error) {
                console.log(`❌ 发生错误: ${error.message}`)
                console.log('请重新输入您的问题。\n')
            }
        }
    } finally {
        if (!closed) {
            rl.close()
        }
    }
}

try {
    await main()
} catch (error) {
    console.error(`❌ 运行错误：${error.message}`)
    process.exit(1)
}
