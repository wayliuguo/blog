// 05-transaction.ts：QueryRunner 事务与并发安全（防超卖）
// 运行： npm run transaction
import 'dotenv/config'
import { AppDataSource } from './data-source'

async function main() {
    const ds = AppDataSource
    await ds.initialize()

    console.log('=== 1. QueryRunner 事务 ===')
    const runner = ds.createQueryRunner()
    await runner.connect()
    await runner.startTransaction()
    try {
        const before = await runner.query(`SELECT stock FROM products WHERE id = 2`)
        await runner.query(`UPDATE products SET stock = stock - 1 WHERE id = 2 AND stock > 0`)
        await runner.query(`INSERT INTO orders (user_id, product_id, qty, amount) VALUES (1, 2, 1, 399.00)`)
        await runner.commitTransaction()
        const after = await runner.query(`SELECT stock FROM products WHERE id = 2`)
        console.log(`  stock ${before[0].stock} → ${after[0].stock}，两条语句一起提交`)
    } catch (e) {
        await runner.rollbackTransaction()
        console.log('  回滚：', (e as Error).message)
    } finally {
        await runner.release()
    }

    console.log('=== 2. 条件更新防超卖（压判断进 WHERE，最简姿势）===')
    // query() 对写操作返回 [rows, rowCount]；RETURNING 的行在 rows 里
    const ret = await ds.query(`UPDATE products SET stock = stock - 1 WHERE id = 3 AND stock >= 1 RETURNING stock`)
    const rows = ret[0] as { stock: number }[]
    console.log('  affected =', ret[1], '，剩余 stock =', rows[0]?.stock ?? '（售罄）')

    console.log('=== 3. FOR UPDATE 锁行再判断 ===')
    const r2 = ds.createQueryRunner()
    await r2.connect()
    await r2.startTransaction()
    try {
        const locked = await r2.query(`SELECT stock FROM products WHERE id = 4 FOR UPDATE`)
        const stock = locked[0].stock
        if (stock >= 1) {
            await r2.query(`UPDATE products SET stock = stock - 1 WHERE id = 4`)
            await r2.query(`INSERT INTO orders (user_id, product_id, qty, amount) VALUES (2, 4, 1, 149.00)`)
        }
        await r2.commitTransaction()
        console.log('  锁行读到的 stock =', stock, '，判断后再扣，事务内该行别人动不了')
    } catch (e) {
        await r2.rollbackTransaction()
        console.log('  回滚：', (e as Error).message)
    } finally {
        await r2.release()
    }

    console.log('=== 4. REPEATABLE READ 写冲突（40001 重试）===')
    let retried = 0
    for (let attempt = 1; attempt <= 3; attempt++) {
        const r3 = ds.createQueryRunner()
        await r3.connect()
        await r3.startTransaction('REPEATABLE READ')
        try {
            await r3.query(`SELECT stock FROM products WHERE id = 5`)
            await r3.query(`UPDATE products SET stock = stock + 1 WHERE id = 5`)
            await r3.commitTransaction()
            console.log(`  第 ${attempt} 次尝试成功（attempted = ${retried} 次冲突重试后）`)
            retried = -1
            break
        } catch (e: unknown) {
            await r3.rollbackTransaction()
            const code = (e as { code?: string }).code
            if (code === '40001') {
                retried++
                console.log(`  第 ${attempt} 次尝试 → could not serialize access（40001），重试`)
                continue
            }
            throw e
        } finally {
            await r3.release()
        }
    }
    if (retried !== -1) console.log('  单会话无并发对手，重试逻辑演示完毕（双会话时序见进阶篇脚本）')

    await ds.destroy()
}

main().catch(e => {
    console.error('运行失败：', e.message)
    process.exit(1)
})
