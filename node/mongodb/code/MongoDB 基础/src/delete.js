// delete.js：删除——deleteOne / deleteMany
// 本脚本自插 demo 用户做实验，跑完删掉，不影响 init 数据
// 运行： npm run delete
const { withDb, fail } = require('./lib')

;(async () => {
    await withDb(async db => {
        const users = db.collection('users')

        // 自插实验数据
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

        const del = await users.deleteOne({ email: 'demo-new@test.com' })
        const delMany = await users.deleteMany({ email: /^demo-/ })
        console.log('  deleteOne → deletedCount =', del.deletedCount)
        console.log('  deleteMany → deletedCount =', delMany.deletedCount, '（不带条件 = 删光整个集合，等同 TRUNCATE）')

        // deletedCount 命中 0 条时就是 0，常用来判断「目标文档到底存不存在」
        const miss = await users.deleteOne({ email: 'not-exist@test.com' })
        console.log('  deleteOne 不存在的 email → deletedCount =', miss.deletedCount)
        console.log('  剩余 users =', await users.countDocuments(), '（回到 init 的 5 人）')
    })
})().catch(fail)
