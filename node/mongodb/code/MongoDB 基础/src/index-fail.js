// index-fail.js：索引失效的两种常见写法——正则包含匹配 / 函数套在索引列上
// 前提：先跑 npm run init；临时插 600 笔 demo 订单让数字有区分度，跑完删掉
// 运行： npm run index-fail
const { withDb, fail, seedDemoOrders, clearDemoOrders, probe } = require('./lib')

;(async () => {
    await withDb(async db => {
        const users = db.collection('users')
        const orders = db.collection('orders')
        await seedDemoOrders(db)

        // ① 正则：/^前缀/ 能按范围收敛，/包含/ 要扫全索引键（看 keysExamined，不是 docsExamined）
        await users.createIndex({ username: 1 })
        const re1 = await users.find({ username: /^张/ }).explain('executionStats')
        const re2 = await users.find({ username: /三/ }).explain('executionStats')
        console.log(
            '  /^张/（前缀）  → stage =',
            re1.queryPlanner.winningPlan.stage,
            '，keysExamined =',
            re1.executionStats.totalKeysExamined,
            '（范围收敛，键数≈命中数）'
        )
        console.log(
            '  /三/（包含）   → stage =',
            re2.queryPlanner.winningPlan.stage,
            '，keysExamined =',
            re2.executionStats.totalKeysExamined,
            '（全部索引键扫一遍——集合越大越亏）'
        )
        await users.dropIndex('username_1')

        // ② 函数套在索引列上 = 失效（$expr + $year 等价 SQL 的 year(created_at)）
        await orders.createIndex({ created_at: 1 })
        await probe('created_at 上套 $year', orders.find({ $expr: { $eq: [{ $year: '$created_at' }, 2024] } }))
        await probe(
            'created_at 范围条件',
            orders.find({ created_at: { $gte: new Date('2024-09-01'), $lt: new Date('2024-10-01') } })
        )
        await orders.dropIndex('created_at_1')

        await clearDemoOrders(db)
    })
})().catch(fail)
