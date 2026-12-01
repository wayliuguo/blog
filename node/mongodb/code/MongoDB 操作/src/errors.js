// errors.js：业务错误统一类型
// service 层抛 HttpError(404, '...')，错误中间件按 status 原样返回；
// Mongoose 的 ValidationError / E11000 / CastError 也在错误中间件里统一翻译
class HttpError extends Error {
    constructor(status, message) {
        super(message)
        this.status = status
    }
}

module.exports = { HttpError }
