// leftmost.js：复合索引的最左前缀——跳过最左列就用不上索引；顺带看覆盖索引
// 前提：先跑 npm run init；为了让 explain 的数字有区分度，临时插 600 笔 demo 订单，跑完删掉
// 运行： npm run leftmost
const { withDb, fail, seedDemoOrders, clearDemoOrders, probe } = require('./lib')

;(async () => {
    await withDb(async db => {
        const orders = db.collection('orders')
        const uids = await seedDemoOrders(db)

        // ✅ 等值命中最左列
        await probe('user_id 等值', orders.find({ user_id: uids[0] }))
        // ✅ 等值 + 范围（最左列在，后面的列才能接着用）
        await probe(
            'user_id + created_at 范围',
            orders.find({ user_id: uids[0], created_at: { $gt: new Date('2024-06-01') } })
        )
        // ❌ 跳过了最左列 user_id：复合索引用不上，退化成全集合扫描
        await probe('只有 created_at（跳过最左列）', orders.find({ created_at: { $gt: new Date('2024-11-01') } }))

        // 覆盖索引：projection 只取索引里的列就不回表（PROJECTION_COVERED / docsExamined = 0）
        const covered = await orders
            .find({ user_id: uids[0] }, { projection: { user_id: 1, created_at: 1, _id: 0 } })
            .explain('executionStats')
        console.log(
            '  覆盖索引（只查 user_id + created_at）→ stage =',
            covered.queryPlanner.winningPlan.stage,
            '，docsExamined =',
            covered.executionStats.totalDocsExamined,
            '（不回表）'
        )

        await clearDemoOrders(db)
    })
})().catch(fail)
