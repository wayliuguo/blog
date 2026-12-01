// 02-crud.js：基本 CRUD——查询 / 插入 / 更新 / 删除 + 分页
// 前提：先跑 npm run init（本脚本只在 init 的 5 个用户上「读」，写操作全用自插自删的 demo 用户，跑完不留痕）
// mongosh 里的 db.users.find(...)，在驱动里就是 users.find(...)：方法同名，只是把 db.users 换成 collection 对象
// 运行： npm run crud
const { withDb, fail } = require('./lib')

;(async () => {
    await withDb(async db => {
        const users = db.collection('users')
        const orders = db.collection('orders')
        console.log('（数据来自 npm run init：users 5 人 / orders 12 笔）')

        // ---------- 1. 查询 ----------
        console.log('=== 1. 查询：find() 与查询操作符 ===')
        const all = await users.find().toArray()
        const normal = await users.find({ status: 1 }).toArray() // 等值条件：对标 WHERE status = 1
        const rich = await users.find({ balance: { $gt: 300 } }).toArray() // $gt：对标 WHERE balance > 300
        const zhang = await users.find({ username: /张/ }).toArray() // 正则：对标 WHERE username LIKE '%张%'
        const ages = await users.find({ age: { $in: [25, 28] } }).toArray() // $in：对标 WHERE age IN (25, 28)
        console.log('  find() 全部 →', all.length, '人：', all.map(u => u.username).join('、'))
        console.log(
            '  find({ status: 1 }) →',
            normal.map(u => u.username).join('、'),
            '（status=1 正常；赵六 status=2 被滤掉）'
        )
        console.log('  find({ balance: { $gt: 300 } }) →', rich.map(u => u.username).join('、'))
        console.log('  find({ username: /张/ }) →', zhang.map(u => u.username).join('、'))
        console.log('  find({ age: { $in: [25, 28] } }) →', ages.map(u => u.username).join('、'))

        // 排序 + 限制：对标 ORDER BY ... LIMIT
        const top3 = await users.find({}, { sort: { balance: -1 }, limit: 3 }).toArray()
        console.log('  find({}).sort({ balance: -1 }).limit(3) →', top3.map(u => u.username).join('、'), '（余额前三）')

        // 投影：第二个参数只取需要的字段，_id 也要显式排掉
        const brief = await users.find({}, { projection: { username: 1, balance: 1, _id: 0 } }).toArray()
        console.log('  投影 { username: 1, balance: 1, _id: 0 } 的第一条 →', JSON.stringify(brief[0]))
        // 单条查询：findOne 返回文档本身，找不到返回 null
        const single = await users.findOne({ email: 'lisi@example.com' })
        console.log(
            '  findOne({ email: "lisi@example.com" }) →',
            single ? single.username : null,
            '（找不到时返回 null，别忘了判空）'
        )

        // ---------- 2. 插入 ----------
        console.log('=== 2. 插入：insertOne / insertMany（demo 用户，跑完会删）===')
        const one = await users.insertOne({
            email: 'demo-new@test.com',
            username: '演示用户',
            age: 20,
            status: 1,
            balance: 0,
            created_at: new Date()
        })
        const many = await users.insertMany([
            { email: 'demo-a@test.com', username: '演示甲', age: 17, status: 1, balance: 0, created_at: new Date() },
            { email: 'demo-b@test.com', username: '演示乙', age: 19, status: 1, balance: 0, created_at: new Date() }
        ])
        console.log(
            '  insertOne → insertedCount =',
            one.acknowledged ? 1 : 0,
            '，insertedId =',
            one.insertedId.toString(),
            '（_id 是驱动在客户端生成的）'
        )
        console.log('  insertMany → insertedCount =', many.insertedCount, '（批量插入一次往返，比循环 insertOne 快）')

        // ---------- 3. 更新 ----------
        console.log('=== 3. 更新：updateOne / updateMany ===')
        const upd = await users.updateOne({ email: 'demo-new@test.com' }, { $set: { balance: 100 } })
        const updMany = await users.updateMany(
            { email: /^demo-/, age: { $lt: 18 } },
            { $set: { status: 3 } } // 3=注销：未成年演示用户
        )
        console.log('  updateOne → matchedCount =', upd.matchedCount, '，modifiedCount =', upd.modifiedCount)
        console.log('  updateMany → matchedCount =', updMany.matchedCount, '，modifiedCount =', updMany.modifiedCount)
        console.log('  两个数不相等 = 匹配到了但值本来一样（没真的改）；不写 $set 直接传文档会「整条替换」，千万注意')
        // $inc：原子自增，对标 UPDATE users SET balance = balance + 100
        const inc = await users.updateOne({ email: 'demo-new@test.com' }, { $inc: { balance: 100 } })
        console.log(
            '  $inc 原子自增 → matchedCount =',
            inc.matchedCount,
            '，余额 =',
            (await users.findOne({ email: 'demo-new@test.com' })).balance
        )

        // ---------- 4. 删除 ----------
        console.log('=== 4. 删除：deleteOne / deleteMany（清掉 demo 用户）===')
        const del = await users.deleteOne({ email: 'demo-new@test.com' })
        const delMany = await users.deleteMany({ email: /^demo-/ })
        console.log('  deleteOne → deletedCount =', del.deletedCount)
        console.log(
            '  deleteMany → deletedCount =',
            delMany.deletedCount,
            '（deleteMany 不带条件 = 删光整个集合，等同 TRUNCATE）'
        )
        console.log('  剩余 users =', await users.countDocuments(), '（回到 init 的 5 人）')

        // ---------- 5. 分页：skip/limit 与 _id 游标 ----------
        console.log('=== 5. 分页：skip/limit 与 _id 游标 ===')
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
        console.log(
            '  _id 前 4 字节是插入时间戳（见正文 ObjectId 一节），所以按 _id 排序 ≈ 按插入时间排序，游标分页才敢用它'
        )

        // ---------- 6. 结果怎么读 ----------
        console.log('=== 6. 写操作的返回值怎么看 ===')
        console.log('  insertOne   → acknowledged / insertedId')
        console.log('  updateXxx   → matchedCount（匹配到几行）与 modifiedCount（真正改动了几行）')
        console.log('  deleteXxx   → deletedCount；命中 0 条时就是 0，可用来判断"目标文档是否存在"')
    })
})().catch(fail)
