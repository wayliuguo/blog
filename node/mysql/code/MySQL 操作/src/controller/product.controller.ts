import { NextFunction, Request, Response } from 'express'
import { HttpError } from '../middleware/errorHandler'
import * as productService from '../service/product.service'

/**
 * controller 层：解析请求参数 → 调 service → 组装响应与状态码。
 * 乐观锁 CAS、重试策略、库存不足判定都在 service 层。
 */

// GET /products —— 列表
export async function list(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        res.json(await productService.list())
    } catch (err) {
        next(err)
    }
}

// PUT /products/:id/stock —— body {delta}（正负都行）
export async function updateStock(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const id = Number(req.params.id)
        if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'id 必须是正整数')
        const delta = Number(req.body?.delta)
        if (!Number.isInteger(delta) || delta === 0) throw new HttpError(400, 'delta 必须是非 0 整数')
        res.json(await productService.updateStock(id, delta))
    } catch (err) {
        next(err)
    }
}
