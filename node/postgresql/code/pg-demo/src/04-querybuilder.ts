// 04-querybuilder.ts：QueryBuilder 与 PG 特色 SQL（CTE / 窗口函数 / UPSERT）
// 运行： npm run querybuilder
import 'dotenv/config'
import { AppDataSource } from './data-source'

async function main() {
    const ds = AppDataSource
    await ds.initialize()

    console.log('=== 1. QueryBuilder 组装 ===')
    const rows = await ds
        .getRepository('Product')
        .createQueryBuilder('p')
        .select(['p.name AS name', 'p.price AS price'])
        .where('p.category = :c AND p.stock >= :s', { c: '外设', s: 100 })
        .orderBy('p.price', 'DESC')
        .limit(2)
        .getRawMany()
    rows.forEach(r => console.log(`  ${r.name} ￥${r.price}（外设库存 ≥100）`))

    console.log('=== 2. TypeORM 写不了的 SQL，用 query 原样发 ===')
    // 递归 CTE：TypeORM QueryBuilder 没有 WITH 语法，直接用 query()，这叫"下探"
    const tree = await ds.query(`
        WITH RECURSIVE org AS (
            SELECT id, name, manager_id, 1 AS depth FROM employees WHERE manager_id IS NULL
            UNION ALL
            SELECT e.id, e.name, e.manager_id, org.depth + 1 FROM employees e JOIN org ON e.manager_id = org.id
        )
        SELECT name, depth FROM org ORDER BY depth, id
    `)
    tree.forEach((r: { name: string; depth: number }) =>
        console.log(`  ${'  '.repeat(r.depth - 1)}${r.name}（第 ${r.depth} 层）`)
    )

    console.log('=== 3. 窗口函数：组内排名 ===')
    const ranked = await ds.query(`
        SELECT name, total, RANK() OVER (ORDER BY total DESC) AS rk FROM (
            SELECT u.name, SUM(o.amount) AS total
            FROM users u JOIN orders o ON o.user_id = u.id
            GROUP BY u.id, u.name
        ) t ORDER BY rk LIMIT 3
    `)
    ranked.forEach((r: { name: string; total: string; rk: number }) =>
        console.log(`  第 ${r.rk} 名 ${r.name}，累计 ${r.total}`)
    )

    console.log('=== 4. RETURNING：写操作直接拿回行 ===')
    // 注意：TypeORM 的 query() 对写操作返回 [rows, rowCount]，行在第一项里
    const ret = await ds.query(
        `UPDATE jobs SET status = 'running', locked_by = 'worker-1'
         WHERE id = (SELECT id FROM jobs WHERE status = 'pending' ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED)
         RETURNING id, payload`
    )
    const claimed = ret[0] as { id: number; payload: unknown }[]
    claimed.forEach(r =>
        console.log(`  抢到任务 ${r.id}，payload = ${JSON.stringify(r.payload)}（SKIP LOCKED 任务队列见进阶篇）`)
    )
    await ds.query(`UPDATE jobs SET status = 'pending', locked_by = NULL WHERE status = 'running'`)

    await ds.destroy()
}

main().catch(e => {
    console.error('运行失败：', e.message)
    process.exit(1)
})
