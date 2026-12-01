// compare.js：补索引的前后对比——同一条件从 COLLSCAN 到 IXSCAN，docsExamined 的变化
// 前提：先跑 npm run init；临时插 600 笔 demo 订单让数字有区分度，跑完删掉
// 运行： npm run compare
const { withDb, fail, seedDemoOrders, clearDemoOrders, probe } = require('./lib')

;(async () => {
    await withDb(async db => {
        const orders = db.collection('orders')
        const uids = await seedDemoOrders(db)

        // 有索引：user_id 是复合索引的最左列
        await probe('user_id 等值（复合索引最左列）', orders.find({ user_id: uids[0] }))
        // 无索引：orders 上没有 status 的索引
        await probe('status 等值（orders 无此索引）', orders.find({ status: 1 }))
        // 补上索引再看一遍
        await orders.createIndex({ status: 1 })
        await probe('status 等值（补索引后）', orders.find({ status: 1 }))
        await orders.dropIndex('status_1')

        await clearDemoOrders(db)
    })
})().catch(fail)
