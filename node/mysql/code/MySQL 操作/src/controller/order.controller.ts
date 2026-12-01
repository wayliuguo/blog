import { NextFunction, Request, Response } from 'express'
import { HttpError } from '../middleware/errorHandler'
import * as orderService from '../service/order.service'

/**
 * controller 层：解析请求参数 → 调 service → 组装响应与状态码。
 * 下单的事务编排、余额校验都在 service 层，这里只做入参格式校验。
 */

// GET /orders?withUser=1
export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        res.json(await orderService.list(req.query.withUser === '1'))
    } catch (err) {
        next(err)
    }
}

// POST /orders —— 201；余额不足时 service 抛 HttpError(400) 且事务已回滚
export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const { userId, amount } = req.body ?? {}
        if (!Number.isInteger(Number(userId)) || Number(userId) <= 0) {
            throw new HttpError(400, 'userId 必须是正整数')
        }
        if (typeof amount !== 'number' || !(amount > 0)) {
            throw new HttpError(400, 'amount 必须是正数')
        }
        res.status(201).json(await orderService.createOrderWithTransaction(Number(userId), amount))
    } catch (err) {
        next(err)
    }
}

// GET /orders/report —— QueryBuilder 聚合报表
export async function report(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        res.json(await orderService.report())
    } catch (err) {
        next(err)
    }
}
