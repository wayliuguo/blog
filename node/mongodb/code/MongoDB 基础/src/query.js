// query.js：查询——find 的查询操作符、排序投影、findOne 判空
// 前提：先跑 npm run init（本脚本纯读，不改任何数据）
// 运行： npm run query
const { withDb, fail } = require('./lib')

;(async () => {
    await withDb(async db => {
        const users = db.collection('users')

        // mongosh 里的 db.users.find(...)，在驱动里就是 users.find(...)：方法同名，只是把 db.users 换成 collection 对象
        const all = await users.find().toArray()
        const normal = await users.find({ status: 1 }).toArray() // 等值条件：对标 WHERE status = 1
        const rich = await users.find({ balance: { $gt: 300 } }).toArray() // $gt：对标 WHERE balance > 300
        const zhang = await users.find({ username: /张/ }).toArray() // 正则：对标 WHERE username LIKE '%张%'
        const ages = await users.find({ age: { $in: [25, 28] } }).toArray() // $in：对标 WHERE age IN (25, 28)
        console.log('  find() 全部 →', all.map(u => u.username).join('、'))
        console.log('  find({ status: 1 }) →', normal.map(u => u.username).join('、'), '（赵六 status=2 被滤掉）')
        console.log('  find({ balance: { $gt: 300 } }) →', rich.map(u => u.username).join('、'))
        console.log('  find({ username: /张/ }) →', zhang.map(u => u.username).join('、'))
        console.log('  find({ age: { $in: [25, 28] } }) →', ages.map(u => u.username).join('、'))

        // 排序 + 限制：对标 ORDER BY ... LIMIT
        const top3 = await users.find({}, { sort: { balance: -1 }, limit: 3 }).toArray()
        console.log('  find({}).sort({ balance: -1 }).limit(3) →', top3.map(u => u.username).join('、'), '（余额前三）')

        // 投影：第二个参数只取需要的字段，_id 也要显式排掉（接口别把整篇文档吐给前端）
        const brief = await users.find({}, { projection: { username: 1, balance: 1, _id: 0 } }).toArray()
        console.log('  投影 { username: 1, balance: 1, _id: 0 } 的第一条 →', JSON.stringify(brief[0]))

        // 单条查询：findOne 返回文档本身，找不到返回 null（不判空就是 NPE 的温床）
        const single = await users.findOne({ email: 'lisi@example.com' })
        console.log('  findOne({ email: "lisi@example.com" }) →', single ? single.username : null)
    })
})().catch(fail)
