import { NextFunction, Request, Response } from 'express'
import { HttpError } from '../middleware/errorHandler'
import * as userService from '../service/user.service'

/**
 * controller 层：解析请求参数 → 调 service → 组装响应与状态码。
 * 不写业务规则（存在性判定、字段白名单都在 service 层），也不写 SQL。
 * 注意：Express 4 不会自动捕获 async 函数抛出的异常，
 * 所以每个 handler 都 try/catch 后交给 next(err)，由统一错误中间件兜底。
 */

/** 路径参数 :id 的公共校验 */
function parseId(raw: string): number {
    const id = Number(raw)
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'id 必须是正整数')
    return id
}

// GET /users —— 列表
export async function list(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        res.json(await userService.list())
    } catch (err) {
        next(err)
    }
}

// GET /users/:id
export async function getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        res.json(await userService.getById(parseId(req.params.id)))
    } catch (err) {
        next(err)
    }
}

// POST /users —— 201；email 重复由 MySQL 唯一键拦截（errno 1062），错误中间件转 409
export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const body = req.body ?? {}
        const created = await userService.create({
            username: body.username,
            email: body.email,
            phone: body.phone,
            age: body.age,
            balance: body.balance
        })
        res.status(201).json(created)
    } catch (err) {
        next(err)
    }
}

// PUT /users/:id —— 部分更新
export async function update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        res.json(await userService.update(parseId(req.params.id), req.body ?? {}))
    } catch (err) {
        next(err)
    }
}

// DELETE /users/:id —— 204
export async function remove(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        await userService.remove(parseId(req.params.id))
        res.status(204).end()
    } catch (err) {
        next(err)
    }
}

// GET /users/:id/orders —— OneToMany 预加载演示
export async function getOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        res.json(await userService.getOrders(parseId(req.params.id)))
    } catch (err) {
        next(err)
    }
}
