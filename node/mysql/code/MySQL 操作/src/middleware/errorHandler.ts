import { NextFunction, Request, Response } from 'express'

/**
 * 自定义业务错误：service 层抛出时带上期望的 HTTP 状态码，
 * 统一错误中间件据此转成 JSON 响应，避免每个路由自己 try/catch 拼 res。
 */
export class HttpError extends Error {
    constructor(
        public readonly status: number,
        message: string
    ) {
        super(message)
    }
}

/**
 * 统一错误处理（Express 错误中间件必须是 4 个参数，且注册在所有路由之后）：
 * - HttpError        → 按自带状态码返回（400/404/409 等业务语义）
 * - MySQL 重复键(errno 1062 / ER_DUP_ENTRY，如 email 唯一键冲突) → 409
 * - 其余未知错误     → 500：日志打全便于排查，响应不泄露内部细节
 */
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
    if (err instanceof HttpError) {
        res.status(err.status).json({ message: err.message })
        return
    }
    const e = err as { code?: string; errno?: number }
    if (e?.code === 'ER_DUP_ENTRY' || e?.errno === 1062) {
        res.status(409).json({ message: '唯一键冲突：email 已存在' })
        return
    }
    console.error('[error] 未处理异常：', err)
    res.status(500).json({ message: 'internal server error' })
}
