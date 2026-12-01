// middleware/errorHandler.js：全局错误处理——koa 的洋葱模型里，先 use 的在最外圈，
// 所以它必须第一个注册，才能接住后面所有中间件抛出的错误
const { HttpError } = require('../errors')

async function errorHandler(ctx, next) {
    try {
        await next()
    } catch (err) {
        // ① 业务错误：service 抛的 HttpError，status 是什么就返回什么（404/409/400…）
        if (err instanceof HttpError) {
            ctx.status = err.status
            ctx.body = { message: err.message }
            return
        }
        // ② Mongoose 校验失败：写路径的 required/enum/min 在客户端拦 → 422
        if (err.name === 'ValidationError') {
            ctx.status = 422
            ctx.body = {
                message: '参数校验失败',
                details: Object.values(err.errors).map(e => e.message)
            }
            return
        }
        // ③ 唯一索引冲突（email 重复等）：服务端 E11000 → 409，不是 500
        if (err.code === 11000) {
            ctx.status = 409
            const dupKey = Object.keys(err.keyValue || {}).join(', ')
            ctx.body = { message: `唯一键冲突：${dupKey} 已存在` }
            return
        }
        // ④ ObjectId 类型转换失败（漏网的非 24 位十六进制）→ 400
        if (err.name === 'CastError') {
            ctx.status = 400
            ctx.body = { message: `参数格式错误：${err.path} 不是合法的 ${err.kind}` }
            return
        }
        // ⑤ 兜底：500，错误细节打到日志（app.on('error')），不裸奔给客户端
        ctx.status = 500
        ctx.body = { message: '服务器内部错误' }
        ctx.app.emit('error', err, ctx)
    }
}

module.exports = errorHandler
