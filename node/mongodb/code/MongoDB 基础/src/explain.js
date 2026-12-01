// explain.js：explain('executionStats')——一条查询的体检报告，最该看的三个数字
// 前提：先跑 npm run init；临时插 600 笔 demo 订单让数字有区分度，跑完删掉
// 运行： npm run explain
const { withDb, fail, seedDemoOrders, clearDemoOrders } = require('./lib')

;(async () => {
    await withDb(async db => {
        const orders = db.collection('orders')
        const uids = await seedDemoOrders(db)

        const plan = await orders.find({ user_id: uids[0] }).explain('executionStats')
        console.log(
            '  winningPlan.stage                  =',
            plan.queryPlanner.winningPlan.stage,
            '（IXSCAN = 走了索引，COLLSCAN = 全集合扫描）'
        )
        console.log(
            '  executionStats.totalDocsExamined   =',
            plan.executionStats.totalDocsExamined,
            '（扫描的文档数，越小越好）'
        )
        console.log('  executionStats.nReturned           =', plan.executionStats.nReturned, '（返回的文档数）')
        console.log('  executionStats.executionTimeMillis =', plan.executionStats.executionTimeMillis, 'ms（执行时间）')
        // 判断标准：docsExamined >> nReturned，说明扫了远多于需要的文档，该补索引或改写法
        // 注意：executionStats 是真跑一遍查询统计出来的，线上别对大集合随手 explain

        await clearDemoOrders(db)
    })
})().catch(fail)
