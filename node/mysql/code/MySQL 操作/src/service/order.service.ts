import { dataSource as AppDataSource } from '../data-source'
import { User } from '../entity/User'
import { Order } from '../entity/Order'
import { BalanceLog } from '../entity/BalanceLog'
import { HttpError } from '../middleware/errorHandler'

const orderRepo = () => AppDataSource.getRepository(Order)

export async function list(withUser: boolean) {
    // withUser=false：只查订单列；withUser=true：LEFT JOIN 一次查回 user，N+1 的解法之一
    return withUser
        ? orderRepo().find({ relations: { user: true }, order: { id: 'ASC' } })
        : orderRepo().find({ order: { id: 'ASC' } })
}

/**
 * 下单事务：dataSource.transaction 把 5 步包在一个数据库事务里，
 * 回调中抛出任何错误（包括下面的业务错）→ TypeORM 自动 ROLLBACK。
 * ① 查用户余额 → ② 余额不足抛业务错（触发回滚）→ ③ 扣 balance → ④ 插 order → ⑤ 插 balance_log
 * 保证"扣了钱却没有订单/流水"这类脏状态永远不会落库。
 */
export async function createOrderWithTransaction(userId: number, amount: number) {
    return AppDataSource.transaction(async em => {
        // ① 查用户余额
        const user = await em.getRepository(User).findOneBy({ id: String(userId) })
        if (!user) throw new HttpError(404, `用户不存在: id=${userId}`)
        const balance = Number(user.balance)

        // ② 余额不足：从事务回调里抛业务错，TypeORM 捕获后自动 ROLLBACK
        if (balance < amount) {
            throw new HttpError(400, `余额不足：当前余额 ${balance.toFixed(2)}，本次需扣 ${amount.toFixed(2)}`)
        }

        const remaining = (balance - amount).toFixed(2)

        // ③ 扣余额
        await em.update(User, { id: String(userId) }, { balance: remaining })

        // ④ 插订单
        const orderResult = await em.insert(Order, {
            userId: String(userId),
            amount: amount.toFixed(2),
            status: 1
        })
        const orderId = String(orderResult.identifiers[0].id)

        // ⑤ 插余额流水（type=pay，change_amount 记负数表示支出）
        const logResult = await em.insert(BalanceLog, {
            userId: String(userId),
            changeAmount: (-amount).toFixed(2),
            type: 'pay'
        })

        return { orderId, remainingBalance: remaining, balanceLogId: String(logResult.identifiers[0].id) }
    })
}

/**
 * 报表：INNER JOIN users 带出用户名，按 user 分组 COUNT/SUM，只统计 status=1 的有效订单。
 * 教学点：聚合结果不是实体行，用 getRawMany() 拿原始行（字段名就是 select 的别名）。
 */
export async function report() {
    return orderRepo()
        .createQueryBuilder('o')
        .select('u.username', 'username')
        .addSelect('o.user_id', 'userId')
        .addSelect('COUNT(o.id)', 'orderCount')
        .addSelect('SUM(o.amount)', 'totalAmount')
        .innerJoin(User, 'u', 'u.id = o.user_id')
        .where('o.status = :status', { status: 1 })
        .groupBy('o.user_id')
        .orderBy('totalAmount', 'DESC')
        .getRawMany()
}
