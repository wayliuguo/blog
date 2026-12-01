// aggregate-rank.js：聚合管道——$match → $group → $sort → $limit 用户消费排行
// 前提：先跑 npm run init（本脚本纯读，不改任何数据）
// 运行： npm run aggregate-rank
const { withDb, fail } = require('./lib')

;(async () => {
    await withDb(async db => {
        const orders = db.collection('orders')

        const topBuyers = await orders
            .aggregate([
                { $match: { status: 1 } }, // 过滤：对标 WHERE status = 1
                {
                    $group: {
                        // 分组聚合：对标 GROUP BY user_id
                        _id: '$user_id',
                        totalAmount: { $sum: '$amount' }, // 对标 SUM(amount)
                        orderCount: { $sum: 1 } // 对标 COUNT(*)
                    }
                },
                { $sort: { totalAmount: -1 } }, // 对标 ORDER BY totalAmount DESC
                { $limit: 10 }
            ])
            .toArray()
        // 分组键 _id 还是 user_id（ObjectId），看不出是谁——要带用户名得用 $lookup（见 aggregate-lookup.js）
        for (const row of topBuyers) {
            console.log('  总金额 =', row.totalAmount, '，订单数 =', row.orderCount)
        }
    })
})().catch(fail)
