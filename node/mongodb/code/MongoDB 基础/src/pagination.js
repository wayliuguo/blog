// pagination.js：分页——skip/limit 与 _id 游标两种写法
// 前提：先跑 npm run init（本脚本纯读，不改任何数据）
// 运行： npm run pagination
const { withDb, fail } = require('./lib')

;(async () => {
    await withDb(async db => {
        const orders = db.collection('orders')

        // 写法一：skip/limit——对标 LIMIT 3 OFFSET 3；skip 越大越慢（服务端要「数着跳过」）
        const page2 = await orders.find().sort({ _id: 1 }).skip(3).limit(3).toArray()
        console.log('  skip(3).limit(3) → 第 2 页 3 笔，金额：', page2.map(o => o.amount).join('、'))

        // 写法二：_id 游标——拿上一页最后一条的 _id 当条件，翻多深都一样快（列表接口的标准姿势）
        const firstPage = await orders.find().sort({ _id: 1 }).limit(3).toArray()
        const lastId = firstPage[firstPage.length - 1]._id
        const next = await orders
            .find({ _id: { $gt: lastId } })
            .sort({ _id: 1 })
            .limit(3)
            .toArray()
        console.log('  游标分页（_id > 上一页末条）→ 下一页 3 笔，金额：', next.map(o => o.amount).join('、'))
        // _id 前 4 字节是插入时间戳，所以按 _id 排序 ≈ 按插入时间排序，游标分页才敢用它
    })
})().catch(fail)
