// insert.js：插入——insertOne / insertMany
// 本脚本的写操作全用自插自删的 demo 用户，跑完不留痕
// 运行： npm run insert
const { withDb, fail } = require('./lib')

;(async () => {
    await withDb(async db => {
        const users = db.collection('users')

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
        console.log('  insertOne → insertedId =', one.insertedId.toString(), '（_id 是驱动在客户端生成的）')
        console.log('  insertMany → insertedCount =', many.insertedCount, '（批量一次往返，比循环 insertOne 快）')

        // 清理 demo 用户，跑完不留痕
        await users.deleteMany({ email: /^demo-/ })
    })
})().catch(fail)
