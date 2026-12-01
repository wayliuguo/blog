// app.js：koa 组装——中间件顺序就是洋葱模型的层次，注册顺序有讲究：
// 错误处理（最外圈）→ 健康检查 → body 解析 → 业务路由
const Koa = require('koa')
const bodyParser = require('koa-bodyparser')
const errorHandler = require('./middleware/errorHandler')
const userRoutes = require('./routes/user')
const orderRoutes = require('./routes/order')
const { isReady } = require('./db')

function createApp() {
    const app = new Koa()

    // 最外圈：先注册的中间件包住后面所有中间件，错误在这里统一翻译成 HTTP 状态码
    app.use(errorHandler)

    // 健康检查：连接状态位是唯一可靠信号（readyState 1 = 已连接）
    app.use(async (ctx, next) => {
        if (ctx.path === '/health') {
            ctx.body = { ok: isReady() }
            return
        }
        await next()
    })

    // body 解析：POST/PUT 的 JSON 从这里进 ctx.request.body
    app.use(bodyParser())

    // 业务路由
    app.use(userRoutes.routes()).use(userRoutes.allowedMethods())
    app.use(orderRoutes.routes()).use(orderRoutes.allowedMethods())

    // 404 兜底：没有路由接住的请求统一走这里
    app.use(async ctx => {
        ctx.status = 404
        ctx.body = { message: `not found: ${ctx.method} ${ctx.url}` }
    })

    // 500 的错误细节打到控制台（客户端只看到上面兜底的"服务器内部错误"）
    app.on('error', (err, ctx) => {
        console.error('[error]', ctx?.method, ctx?.url, '→', err.message)
    })

    return app
}

module.exports = { createApp }
