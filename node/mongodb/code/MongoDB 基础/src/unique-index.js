// unique-index.js：唯一索引——重复 key 由服务端拦下，错误码 E11000
// 前提：先跑 npm run init（email 唯一索引是 init 建的）
// 运行： npm run unique-index
const { withDb, fail } = require('./lib')

;(async () => {
    await withDb(async db => {
        const users = db.collection('users')

        try {
            await users.insertOne({ email: 'zhangsan@example.com', username: '假冒张三' })
        } catch (err) {
            // 11000 = 唯一索引冲突：接口层应转成 409 冲突，而不是让用户看 500
            console.log('  重复 email → code =', err.code)
        }
    })
})().catch(fail)
