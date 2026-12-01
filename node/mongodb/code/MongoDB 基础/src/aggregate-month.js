// aggregate-month.js：按月分组——$month 取日期字段里的月份做分组键
// 前提：先跑 npm run init（本脚本纯读，不改任何数据）
// 运行： npm run aggregate-month
const { withDb, fail } = require('./lib')

;(async () => {
    await withDb(async db => {
        const orders = db.collection('orders')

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
        // 函数套在字段上吃不到索引（见 index-fail.js）；聚合里无所谓（$group 本来就全量过），普通 find 里要改写成范围条件
    })
})().catch(fail)
