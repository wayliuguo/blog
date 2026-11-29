import { bootstrap } from './data-source'
import { Order } from './entity/Order'
import { OrderItem } from './entity/OrderItem'
import { User } from './entity/User'

/** QueryBuilder：动态条件、分页、聚合——SQL 视角写 ORM */
async function main() {
    const ds = await bootstrap()
    const orders = ds.getRepository(Order)
    const users = ds.getRepository(User)

    // ---------- 动态条件：像拼 WHERE 一样逐个 andWhere ----------
    const recent = await orders
        .createQueryBuilder('o')
        .where('o.status = :status', { status: 1 })
        .orderBy('o.createdAt', 'DESC')
        .take(5)
        .getMany()
    console.log(
        '状态1的最近5单:',
        recent.map(o => `${o.id}(${o.amount})`)
    )

    // ---------- 分页：getManyAndCount 自动多跑一条 COUNT ----------
    const [list, total] = await orders
        .createQueryBuilder('o')
        .orderBy('o.id', 'ASC')
        .skip(10) // OFFSET 10
        .take(5) // LIMIT 5
        .getManyAndCount()
    console.log(`第3页（每页5条）: ${list.map(o => o.id)}，总行数 ${total}`)

    // ---------- 聚合：对照《MySQL 进阶》关联聚合 SQL（JOIN + GROUP BY） ----------
    const top = await orders
        .createQueryBuilder('o')
        .select('u.username', 'username')
        .addSelect('COUNT(o.id)', 'order_cnt')
        .addSelect('SUM(o.amount)', 'total_amount')
        .innerJoin('o.user', 'u') // 用关系路径 JOIN，TypeORM 自动拼 ON 条件
        .groupBy('u.id')
        .orderBy('order_cnt', 'DESC')
        .limit(5)
        .getRawMany()
    console.log('下单最多的前5个用户:')
    for (const r of top) {
        console.log(`  ${r.username}  ${r.order_cnt} 单  合计 ${r.total_amount}`)
    }

    // ---------- 子查询：买过某个商品的用户（EXISTS 语义） ----------
    const buyers = await users
        .createQueryBuilder('u')
        .where(qb2 => {
            const sub = qb2
                .subQuery()
                .select('oi.orderId')
                .from(OrderItem, 'oi')
                .where('oi.productId = :pid')
                .getQuery()
            return `u.id IN ${sub}`
        })
        .setParameters({ pid: 1 })
        .take(5)
        .getMany()
    console.log(
        '买过 1 号商品的用户（前5）:',
        buyers.map(u => u.username)
    )
}

main()
    .then(() => process.exit(0))
    .catch(e => {
        console.error(e)
        process.exit(1)
    })
