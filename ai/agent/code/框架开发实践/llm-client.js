import OpenAI from 'openai'

/**
 * 为本书 "Hello Agents" 定制的 LLM 客户端。
 * 它用于调用任何兼容 OpenAI 接口的服务，并默认使用流式响应。
 */
export class HelloAgentsLLM {
    /** 初始化客户端。优先使用传入参数，如果未提供，则从环境变量加载。 */
    constructor({ model, apiKey, baseUrl, timeout } = {}) {
        this.model = model ?? process.env.MODEL_ID
        apiKey = apiKey ?? process.env.OPENAI_API_KEY
        baseUrl = baseUrl ?? process.env.OPENAI_BASE_URL
        timeout = Number(timeout ?? process.env.LLM_TIMEOUT ?? 60)

        if (!this.model || !apiKey || !baseUrl) {
            throw new Error('模型ID、API密钥和服务地址必须被提供或在.env文件中定义。')
        }

        // openai SDK 的 timeout 单位是毫秒，这里仍以秒为单位传入环境变量
        this.client = new OpenAI({ apiKey, baseURL: baseUrl, timeout: timeout * 1000 })
    }

    /** 调用大语言模型进行思考，并返回其完整响应。echo=false 时静默返回文本，由调用方决定如何展示。 */
    async think(messages, temperature = 0, { echo = true } = {}) {
        if (echo) {
            console.log(`🧠 正在调用 ${this.model} 模型...`)
        }
        try {
            const response = await this.client.chat.completions.create({
                model: this.model,
                messages,
                temperature,
                stream: true
            })

            if (echo) {
                console.log('✅ 大语言模型响应成功:')
            }
            const collectedContent = []
            for await (const chunk of response) {
                if (!chunk.choices?.length) {
                    continue
                }
                const content = chunk.choices[0].delta.content ?? ''
                if (echo) {
                    process.stdout.write(content)
                }
                collectedContent.push(content)
            }
            if (echo) {
                console.log()
            }
            return collectedContent.join('')
        } catch (error) {
            console.log(`❌ 调用LLM API时发生错误: ${error.message}`)
            return null
        }
    }
}
