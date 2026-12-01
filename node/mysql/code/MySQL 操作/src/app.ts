import express, { Request, Response } from 'express'
import { userRoutes } from './routes/user.routes'
import { orderRoutes } from './routes/order.routes'
import { productRoutes } from './routes/product.routes'
import { errorHandler } from './middleware/errorHandler'

/**
 * app 层：Express 组装。
 * 顺序有讲究：json 中间件 → 业务路由 → 404 兜底 → 统一错误处理（必须最后注册）。
 * 各层职责见对应文件头注释。
 */
export function createApp(): express.Express {
    const app = express()

    app.use(express.json())

    app.use('/users', userRoutes)
    app.use('/orders', orderRoutes)
    app.use('/products', productRoutes)

    // 404：没有路由接住的请求统一走这里
    app.use((req: Request, res: Response) => {
        res.status(404).json({ message: `not found: ${req.method} ${req.originalUrl}` })
    })

    // 统一错误处理：HttpError→对应状态码，重复键→409，其余→500（见 middleware/errorHandler.ts）
    app.use(errorHandler)

    return app
}
