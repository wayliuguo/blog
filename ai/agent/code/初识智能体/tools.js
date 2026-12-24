import { tavily } from '@tavily/core'

/**
 * 通过调用 wttr.in API 查询真实的天气信息。
 */
export async function getWeather(city) {
    const url = `https://wttr.in/${encodeURIComponent(city)}?format=j1`

    let response
    try {
        response = await fetch(url)
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`)
        }
    } catch (error) {
        return `错误：查询天气时遇到网络问题 - ${error.message}`
    }

    try {
        const data = await response.json()

        const currentCondition = data.current_condition[0]
        const weatherDesc = currentCondition.weatherDesc[0].value
        const tempC = currentCondition.temp_C

        return `${city}当前天气：${weatherDesc}，气温${tempC}摄氏度`
    } catch (error) {
        return `错误：解析天气数据失败，可能是城市名称无效 - ${error.message}`
    }
}

/**
 * 根据城市和天气，使用 Tavily Search API 搜索并返回景点推荐。
 */
export async function getAttraction(city, weather, apiKey) {
    if (!apiKey) {
        return '错误：未配置 TAVILY_API_KEY。'
    }

    const client = tavily({ apiKey })
    const query = `'${city}' 在'${weather}'天气下最值得去的旅游景点推荐及理由`

    try {
        const response = await client.search(query, {
            searchDepth: 'basic',
            includeAnswer: true
        })

        if (response.answer) {
            return response.answer
        }

        const results = response.results ?? []
        const formattedResults = results.map(result => `- ${result.title}: ${result.content}`)

        if (formattedResults.length === 0) {
            return '抱歉，没有找到相关的旅游景点推荐。'
        }

        return '根据搜索，为您找到以下信息：\n' + formattedResults.join('\n')
    } catch (error) {
        return `错误：执行 Tavily 搜索时出现问题 - ${error.message}`
    }
}
