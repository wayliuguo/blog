// 11-aggregate.js：聚合管道——$match / $group / $sort / $project / $limit / $lookup / $unwind
// 聚合管道 ≈ MySQL 的 GROUP BY + JOIN + 子查询，只是把每一步写成一个阶段，按顺序流过去
// 前提：先跑 npm run init（本脚本纯读，不改任何数据）
// 运行： npm run aggregate
const { withDb, fail } = require('./lib')

;(async () => {
    await withDb(async db => {
        const orders = db.collection('orders')
        console.log('（数据来自 npm run init：orders 12 笔，status=1 已完成）')

        // ---------- 1. 常用阶段：对标 JOIN + GROUP BY 的统计报表 ----------
        console.log('=== 1. $match → $group → $sort → $project：用户消费排行 ===')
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
        console.log('  按用户汇总（_id 还是 user_id，看不出是谁）:')
        for (const row of topBuyers) {
            console.log(
                '    user_id =',
                row._id.toString().slice(-6),
                '…，总金额 =',
                row.totalAmount,
                '，订单数 =',
                row.orderCount
            )
        }

        // ---------- 2. $lookup：关联用户信息（文档库里的 LEFT JOIN）----------
        console.log('=== 2. $lookup + $unwind：把 user_id 换成用户名 ===')
        const spent = await orders
            .aggregate([
                { $match: { status: 1 } },
                { $group: { _id: '$user_id', totalSpent: { $sum: '$amount' } } },
                {
                    $lookup: {
                        // 对标 LEFT JOIN users ON orders.user_id = users._id
                        from: 'users',
                        localField: '_id',
                        foreignField: '_id',
                        as: 'user'
                    }
                },
                { $unwind: '$user' }, // $lookup 结果是数组（0~N 条），$unwind 摊平成对象
                { $project: { _id: 0, username: '$user.username', totalSpent: 1 } }
            ])
            .toArray()
        for (const row of spent) {
            console.log('  ', row.username, '累计消费', row.totalSpent)
        }
        console.log('  $unwind 把 $lookup 产生的数组摊平：$lookup 后 user 是数组，$unwind 后才是对象')

        // 不 $unwind 也能用：点号路径取数组第一个元素
        const withoutUnwind = await orders
            .aggregate([
                { $lookup: { from: 'users', localField: 'user_id', foreignField: '_id', as: 'user' } },
                { $match: { 'user.0.username': '张三' } },
                { $count: 'cnt' }
            ])
            .toArray()
        console.log('  不 $unwind 也能过滤：user.0.username 点号路径 → 张三的订单数 =', withoutUnwind[0]?.cnt)

        // ---------- 3. 按月分组：$month 取日期聚合 ----------
        console.log('=== 3. 按月统计订单总额（$month）===')
        const byMonth = await orders
            .aggregate([
                {
                    $group: {
                        _id: { $month: '$created_at' }, // 取日期字段里的月份（1~12）
                        total: { $sum: '$amount' },
                        count: { $sum: 1 }
                    }
                },
                { $sort: { _id: 1 } }
            ])
            .toArray()
        for (const row of byMonth) {
            console.log('  ', row._id, '月 → 总额', row.total, '，', row.count, '笔')
        }

        console.log('')
        console.log('  阶段顺序很关键：$match 越靠前，后面要处理的数据越少（先用索引过滤，再分组）')
        console.log('  $group 之后字段只剩分组键和聚合结果，要用的字段得在这一步之前取')
    })
})().catch(fail)
