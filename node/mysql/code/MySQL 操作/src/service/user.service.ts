import { dataSource as AppDataSource } from '../data-source'
import { User } from '../entity/User'
import { HttpError } from '../middleware/errorHandler'

/**
 * service 层：业务规则（存在性判定 → 404、字段白名单、decimal 转换）都在这里。
 * 路由/controller 只管状态码，SQL 细节被 repository 封装在这层之下。
 */
const repo = () => AppDataSource.getRepository(User)

export async function list(): Promise<User[]> {
    return repo().find({ order: { id: 'ASC' } })
}

export async function getById(id: number): Promise<User> {
    const user = await repo().findOneBy({ id: String(id) })
    if (!user) throw new HttpError(404, `用户不存在: id=${id}`)
    return user
}

/** POST /users 的请求体（字段全部可缺省，service 内逐字段做运行时校验） */
export interface CreateUserInput {
    username?: unknown
    email?: unknown
    phone?: unknown
    age?: unknown
    balance?: unknown
}

// insert：INSERT 后 identifiers 里带自增 id，再查回整行返回给前端
export async function create(input: CreateUserInput): Promise<User> {
    if (typeof input.username !== 'string' || !input.username.trim()) throw new HttpError(400, 'username 必填')
    if (typeof input.email !== 'string' || !input.email.includes('@')) throw new HttpError(400, 'email 必填且需合法')
    if (input.age !== undefined && input.age !== null && !Number.isInteger(Number(input.age))) {
        throw new HttpError(400, 'age 必须是整数')
    }
    const result = await repo().insert({
        username: input.username.trim(),
        email: input.email.trim(),
        phone: typeof input.phone === 'string' && input.phone ? input.phone : null,
        age: input.age === undefined || input.age === null ? null : Number(input.age),
        // decimal 列统一走字符串，避免 JS 浮点数写入产生精度尾巴
        balance: input.balance === undefined ? '0.00' : Number(input.balance).toFixed(2)
    })
    const id = String(result.identifiers[0].id)
    const created = await repo().findOneBy({ id })
    if (!created) throw new HttpError(500, `创建后查询失败: id=${id}`)
    return created
}

// PUT 只开放这些字段：email 是登录账号不允许随意改，version/created_at 由系统管
const UPDATE_FIELDS = ['username', 'phone', 'age', 'status', 'balance'] as const

export async function update(id: number, body: Record<string, unknown>): Promise<User> {
    await getById(id) // 先确认存在，404 语义在这里产生
    const patch: Record<string, unknown> = {}
    for (const field of UPDATE_FIELDS) {
        if (body[field] !== undefined) patch[field] = body[field]
    }
    if (Object.keys(patch).length === 0) throw new HttpError(400, '没有可更新字段')
    if (patch['balance'] !== undefined) patch['balance'] = Number(patch['balance']).toFixed(2)
    if (patch['age'] !== undefined && !Number.isInteger(Number(patch['age']))) {
        throw new HttpError(400, 'age 必须是整数')
    }
    await repo().update(id, patch)
    const updated = await repo().findOneBy({ id: String(id) })
    if (!updated) throw new HttpError(500, `更新后查询失败: id=${id}`)
    return updated
}

export async function remove(id: number): Promise<void> {
    const result = await repo().delete(id)
    if (!result.affected) throw new HttpError(404, `用户不存在: id=${id}`)
}

/**
 * OneToMany 预加载：relations 指定后 TypeORM 生成一条 LEFT JOIN，
 * 一次查询同时拿回用户和他的全部订单（对比循环逐个查询的 N+1 写法）。
 */
export async function getOrders(id: number) {
    const user = await repo().findOne({
        where: { id: String(id) },
        relations: { orders: true },
        order: { id: 'ASC', orders: { id: 'ASC' } }
    })
    if (!user) throw new HttpError(404, `用户不存在: id=${id}`)
    return { userId: user.id, username: user.username, orders: user.orders ?? [] }
}
