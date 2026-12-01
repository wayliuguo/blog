// update.js：更新——updateOne / updateMany / $set / $inc
// 本脚本自插 demo 用户做实验，跑完删掉，不影响 init 数据
// 运行： npm run update
const { withDb, fail } = require('./lib')

;(async () => {
    await withDb(async db => {
        const users = db.collection('users')

        // 自插实验数据（update 是写操作，不在演示数据上动刀）
        await users.insertMany([
            {
                email: 'demo-new@test.com',
                username: '演示用户',
                age: 20,
                status: 1,
                balance: 0,
                created_at: new Date()
            },
            { email: 'demo-a@test.com', username: '演示甲', age: 17, status: 1, balance: 0, created_at: new Date() },
            { email: 'demo-b@test.com', username: '演示乙', age: 19, status: 1, balance: 0, created_at: new Date() }
        ])

        const upd = await users.updateOne({ email: 'demo-new@test.com' }, { $set: { balance: 100 } })
        const updMany = await users.updateMany(
            { email: /^demo-/, age: { $lt: 18 } },
            { $set: { status: 3 } } // 3=注销：未成年演示用户
        )
        console.log('  updateOne $set → matchedCount =', upd.matchedCount, '，modifiedCount =', upd.modifiedCount)
        console.log(
            '  updateMany $set → matchedCount =',
            updMany.matchedCount,
            '，modifiedCount =',
            updMany.modifiedCount
        )
        // matchedCount ≠ modifiedCount = 匹配到了但值本来一样（没真的改）；不写 $set 直接传文档会「整条替换」，千万注意

        // $inc：原子自增，对标 UPDATE users SET balance = balance + 100（并发下也安全）
        const inc = await users.updateOne({ email: 'demo-new@test.com' }, { $inc: { balance: 100 } })
        console.log(
            '  $inc 原子自增 → matchedCount =',
            inc.matchedCount,
            '，余额 =',
            (await users.findOne({ email: 'demo-new@test.com' })).balance
        )

        // 清理 demo 用户
        await users.deleteMany({ email: /^demo-/ })
    })
})().catch(fail)
