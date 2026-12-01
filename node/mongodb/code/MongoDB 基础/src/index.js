// index.js：索引的创建与幂等——init 建好的索引怎么看、createIndex 重复执行不报错
// 前提：先跑 npm run init（users 的 email 唯一索引、orders 的 user_id+created_at 复合索引都是 init 建的）
// 运行： npm run index
const { withDb, fail } = require('./lib')

;(async () => {
    await withDb(async db => {
        const users = db.collection('users')
        const orders = db.collection('orders')

        console.log('  users  →', (await users.indexes()).map(i => i.name + (i.unique ? ' (unique)' : '')).join('、'))
        console.log('  orders →', (await orders.indexes()).map(i => i.name).join('、'))

        // createIndex 是幂等的：索引已存在时不报错，直接返回索引名
        await orders.createIndex({ user_id: 1, created_at: -1 })
        console.log('  createIndex 重复执行不报错（幂等）')
        // 索引不是白建的——每个索引都拖慢写入、占内存，要按真实查询建（等值列在前、范围列在后）
    })
})().catch(fail)
