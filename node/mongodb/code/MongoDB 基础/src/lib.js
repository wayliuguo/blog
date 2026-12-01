// lib.js：所有脚本共用的连接与演示工具
// 敏感信息走 .env；withDb 只做「连上 → 把 db 交给回调 → 无论如何都关掉连接」这一件事
require('dotenv').config()
const { MongoClient } = require('mongodb')

// 默认连本机 mongod 的 mongo_demo 库
const URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/mongo_demo'
const DB_NAME = process.env.MONGO_DB || 'mongo_demo'
// 选了 3 秒：本机没起 mongod 时立刻报错，不用等默认的 30 秒
const TIMEOUT = Number(process.env.MONGO_TIMEOUT_MS || 3000)

// 所有脚本都从这个入口进去：db 就是 client.db('mongo_demo')
async function withDb(fn) {
    const client = new MongoClient(URI, { serverSelectionTimeoutMS: TIMEOUT })
    try {
        await client.connect()
        return await fn(client.db(DB_NAME), client)
    } finally {
        await client.close()
    }
}

// 统一的失败出口：脚本报错时打印原因并以非 0 退出
function fail(err) {
    console.error('运行失败：', err.message)
    console.error('（请确认本机 mongod 已启动，或修改 .env 里的 MONGO_URI）')
    process.exit(1)
}

// 临时插 600 笔带 demo: true 标记的订单，让 explain 的数字有区分度（5 行小表上优化器不走索引）
// 多个索引/优化演示脚本共用；跑完调 clearDemoOrders 清掉，不影响 init 的 12 笔基础订单
async function seedDemoOrders(db) {
    const uids = (
        await db
            .collection('users')
            .find({}, { projection: { _id: 1 } })
            .toArray()
    ).map(u => u._id)
    await db.collection('orders').insertMany(
        Array.from({ length: 600 }, (_, i) => ({
            user_id: uids[i % uids.length],
            amount: (i + 1) * 10,
            status: i % 3 === 0 ? 1 : 2,
            created_at: new Date(2024, i % 12, (i % 27) + 1),
            demo: true
        }))
    )
    return uids
}

// 删掉 seedDemoOrders 插的演示订单，orders 回到 init 的 12 笔
async function clearDemoOrders(db) {
    await db.collection('orders').deleteMany({ demo: true })
}

// explain 摘要：打印执行计划里最该看的三个数字——走没走索引（stage）、扫了多少文档、返回多少
async function probe(label, cursor) {
    const plan = await cursor.explain('executionStats')
    const win = plan.queryPlanner.winningPlan
    const inner = win.inputStage ? win.inputStage.stage : ''
    const s = plan.executionStats
    console.log(
        '  ' + label.padEnd(30),
        'stage =',
        (win.stage + (inner ? ' / ' + inner : '')).padEnd(14),
        'docsExamined =',
        String(s.totalDocsExamined).padEnd(5),
        'nReturned =',
        s.nReturned
    )
}

module.exports = { URI, DB_NAME, withDb, fail, seedDemoOrders, clearDemoOrders, probe }
