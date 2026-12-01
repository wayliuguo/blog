// aggregate-lookup.js：$lookup 关联用户信息——文档库里的 LEFT JOIN
// 前提：先跑 npm run init（本脚本纯读，不改任何数据）
// 运行： npm run aggregate-lookup
const { withDb, fail } = require('./lib')

;(async () => {
    await withDb(async db => {
        const orders = db.collection('orders')

        // $lookup + $unwind：把 user_id 换成用户名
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

        // 不 $unwind 也能用：点号路径取数组第一个元素
        const withoutUnwind = await orders
            .aggregate([
                { $lookup: { from: 'users', localField: 'user_id', foreignField: '_id', as: 'user' } },
                { $match: { 'user.0.username': '张三' } },
                { $count: 'cnt' }
            ])
            .toArray()
        console.log('  不 $unwind 也能过滤：user.0.username 点号路径 → 张三的订单数 =', withoutUnwind[0]?.cnt)
    })
})().catch(fail)
