import { tavily } from '@tavily/core'

export const SEARCH_DESCRIPTION =
    '一个网页搜索引擎。当你需要回答关于时事、事实以及在你的知识库中找不到的信息时，应使用此工具。'

/**
 * 一个基于 Tavily Search API 的实战网页搜索引擎工具。
 * 它会智能地解析搜索结果，优先返回直接答案或前三条结果的摘要。
 */
export async function search(query) {
    console.log(`🔍 正在执行 [Tavily] 网页搜索: ${query}`)
    try {
        const apiKey = process.env.TAVILY_API_KEY
        if (!apiKey) {
            return '错误：TAVILY_API_KEY 未在 .env 文件中配置。'
        }

        const client = tavily({ apiKey })
        const response = await client.search(query, {
            searchDepth: 'basic',
            includeAnswer: true
        })

        // 智能解析：优先返回直接答案
        if (response.answer) {
            return response.answer
        }

        const results = response.results ?? []
        if (results.length === 0) {
            return `对不起，没有找到关于 '${query}' 的信息。`
        }

        // 如果没有直接答案，则返回前三个搜索结果的摘要
        return results
            .slice(0, 3)
            .map((res, i) => `[${i + 1}] ${res.title ?? ''}\n${res.content ?? ''}`)
            .join('\n\n')
    } catch (error) {
        return `搜索时发生错误: ${error.message}`
    }
}

/** 一个工具执行器，负责管理和执行工具。 */
export class ToolExecutor {
    constructor() {
        this.tools = {}
    }

    /** 向工具箱中注册一个新工具。 */
    registerTool(name, description, func) {
        if (name in this.tools) {
            console.log(`警告：工具 '${name}' 已存在，将被覆盖。`)
        }
        this.tools[name] = { description, func }
        console.log(`工具 '${name}' 已注册。`)
    }

    /** 根据名称获取一个工具的执行函数。 */
    getTool(name) {
        return this.tools[name]?.func
    }

    /** 获取所有可用工具的格式化描述字符串。 */
    getAvailableTools() {
        return Object.entries(this.tools)
            .map(([name, info]) => `- ${name}: ${info.description}`)
            .join('\n')
    }
}
