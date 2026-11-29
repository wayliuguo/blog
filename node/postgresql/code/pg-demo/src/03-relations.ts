// 03-relations.ts：关联加载与 N+1
// 运行： npm run relation
import 'dotenv/config'
import { AppDataSource } from './data-source'
import { User } from './entity/User'

async function main() {
    const ds = AppDataSource
    await ds.initialize()
    const repo = ds.getRepository(User)

    console.log('=== 1. relations 全量关联 ===')
    const users = await repo.find({
        relations: { orders: true },
        select: { id: true, name: true, orders: { id: true, amount: true, status: true } },
        order: { id: 'ASC' }
    })
    for (const u of users.slice(0, 3)) {
        console.log(`  ${u.name}：${u.orders?.length ?? 0} 张订单，金额 = [${u.orders?.map(o => o.amount).join(', ')}]`)
    }
    // PG 的 NUMERIC→string 在关联对象里同样生效
    console.log('  关联里 amount 的类型 =', typeof users[0].orders?.[0].amount)

    console.log('=== 2. QueryBuilder join ===')
    const rows = await repo
        .createQueryBuilder('u')
        .leftJoin('u.orders', 'o')
        .select(['u.name AS name', 'o.id AS order_id', 'o.amount AS amount'])
        .where('o.status = :status', { status: 'paid' })
        .orderBy('o.created_at', 'DESC')
        .limit(3)
        .getRawMany()
    rows.forEach(r => console.log(`  ${r.name} 的订单 ${r.order_id}（${r.amount}）`))

    console.log('=== 3. 关联统计（不拉全量行）===')
    const stats = await repo
        .createQueryBuilder('u')
        .leftJoin('u.orders', 'o')
        .select(['u.name AS name', 'COUNT(o.id)::int AS cnt', 'COALESCE(SUM(o.amount), 0) AS total'])
        .groupBy('u.id')
        .orderBy('total', 'DESC')
        .getRawMany()
    stats.slice(0, 3).forEach(r => console.log(`  ${r.name}：${r.cnt} 张订单，累计 ${r.total}`))

    await ds.destroy()
}

main().catch(e => {
    console.error('运行失败：', e.message)
    process.exit(1)
})
