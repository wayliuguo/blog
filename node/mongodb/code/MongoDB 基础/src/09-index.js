// 09-index.js：索引的创建、唯一索引与失效场景
// 前提：先跑 npm run init（users 上的 email 唯一索引、orders 上的 user_id+created_at 复合索引都是 init 建的）
// 为了让 explain 的数字有区分度，本脚本会临时插 600 笔带 demo: true 标记的订单，跑完删掉，不影响 init 数据
// 运行： npm run index
const { withDb, fail } = require('./lib')

// 打印执行计划里最该看的三个数字：走没走索引（stage）、扫了多少文档、返回多少
async function probe(label, cursor) {
    const plan = await cursor.explain('executionStats')
    const win = plan.queryPlanner.winningPlan
    const inner = win.inputStage ? win.inputStage.stage : ''
    console.log(
        '  ' + label.padEnd(34),
        'stage =',
        (win.stage + (inner ? ' / ' + inner : '')).padEnd(14),
        'docsExamined =',
        String(plan.executionStats.totalDocsExamined).padEnd(5),
        'nReturned =',
        plan.executionStats.nReturned
    )
}

;(async () => {
    await withDb(async db => {
        const users = db.collection('users')
        const orders = db.collection('orders')

        // ---------- 1. 索引现状：init 建好的 ----------
        console.log('=== 1. 索引现状（npm run init 建的）===')
        console.log('  users  →', (await users.indexes()).map(i => i.name + (i.unique ? ' (unique)' : '')).join('、'))
        console.log('  orders →', (await orders.indexes()).map(i => i.name).join('、'))
        // createIndex 是幂等的：索引已存在时不报错，直接返回索引名
        await orders.createIndex({ user_id: 1, created_at: -1 })
        console.log('  createIndex 重复执行不报错（幂等），但每个索引都拖慢写入、占内存，要按真实查询建')

        // ---------- 2. 唯一索引：E11000 ----------
        console.log('=== 2. 唯一索引：重复 email 会被服务端拦下 ===')
        try {
            await users.insertOne({ email: 'zhangsan@example.com', username: '假冒张三' })
        } catch (err) {
            console.log('  重复 email → code =', err.code, '（11000 = 唯一索引冲突，接口层应转成 409 而不是 500）')
        }

        // ---------- 3. 临时造量：600 笔订单（demo: true，跑完删）----------
        const uids = (await users.find({}, { projection: { _id: 1 } }).toArray()).map(u => u._id)
        await orders.insertMany(
            Array.from({ length: 600 }, (_, i) => ({
                user_id: uids[i % uids.length],
                amount: (i + 1) * 10,
                status: i % 3 === 0 ? 1 : 2,
                created_at: new Date(2024, i % 12, (i % 27) + 1),
                demo: true
            }))
        )
        console.log(
            '=== 3. 临时造量完成：orders =',
            await orders.countDocuments(),
            '条（600 条 demo 数据，跑完删除）==='
        )

        // ---------- 4. 复合索引最左前缀（和 MySQL 一样）----------
        console.log('=== 4. 复合索引 { user_id: 1, created_at: -1 } 的最左前缀 ===')
        // ✅ 等值命中最左列
        await probe('user_id 等值', orders.find({ user_id: uids[0] }))
        // ✅ 等值 + 范围（最左列在，后面的列才能接着用）
        await probe(
            'user_id + created_at 范围',
            orders.find({ user_id: uids[0], created_at: { $gt: new Date('2024-06-01') } })
        )
        // ❌ 跳过了最左列 user_id：复合索引用不上
        await probe('只有 created_at（跳过最左列）', orders.find({ created_at: { $gt: new Date('2024-11-01') } }))

        // ---------- 5. 正则：前缀匹配能按范围收敛，包含匹配要扫全索引键 ----------
        console.log('=== 5. 正则：/^前缀/ 按范围收敛，/包含/ 扫全索引键 ===')
        await users.createIndex({ username: 1 })
        // 正则的差别在 keysExamined（扫了多少个索引键）：前缀匹配能定位到一段范围，包含匹配只能全键扫一遍
        const re1 = await users.find({ username: /^张/ }).explain('executionStats')
        const re2 = await users.find({ username: /三/ }).explain('executionStats')
        console.log(
            '  /^张/（前缀）  → stage =',
            re1.queryPlanner.winningPlan.stage,
            '，keysExamined =',
            re1.executionStats.totalKeysExamined,
            '（范围收敛，键数≈命中数）'
        )
        console.log(
            '  /三/（包含）   → stage =',
            re2.queryPlanner.winningPlan.stage,
            '，keysExamined =',
            re2.executionStats.totalKeysExamined,
            '（5 个键全扫了一遍——集合越大越亏）'
        )
        await users.dropIndex('username_1')
        console.log('  （演示用的 username 索引已 drop，跑完不留痕）')

        // ---------- 6. 函数套在索引列上 = 失效 ----------
        console.log('=== 6. $expr + $year 套在索引列上（等价 SQL 的 year(created_at)）===')
        await orders.createIndex({ created_at: 1 })
        // ❌ 把函数作用在索引列上
        await probe('created_at 上套 $year', orders.find({ $expr: { $eq: [{ $year: '$created_at' }, 2024] } }))
        // ✅ 改写成范围条件
        await probe(
            'created_at 范围条件',
            orders.find({ created_at: { $gte: new Date('2024-09-01'), $lt: new Date('2024-10-01') } })
        )
        await orders.dropIndex('created_at_1')

        // ---------- 7. 覆盖索引：只查索引里的列就不回表 ----------
        console.log('=== 7. 覆盖索引：projection 只取索引里的列 ===')
        const covered = await orders
            .find({ user_id: uids[0] }, { projection: { user_id: 1, created_at: 1, _id: 0 } })
            .explain('executionStats')
        const fetchFull = await orders.find({ user_id: uids[0] }).explain('executionStats')
        console.log(
            '  只查 user_id + created_at（都在复合索引里）→ stage =',
            covered.queryPlanner.winningPlan.stage,
            '，docsExamined =',
            covered.executionStats.totalDocsExamined,
            '（PROJECTION_COVERED = 不回表）'
        )
        console.log(
            '  同条件查全列 → stage =',
            fetchFull.queryPlanner.winningPlan.stage,
            '，docsExamined =',
            fetchFull.executionStats.totalDocsExamined,
            '（FETCH 就是回表）'
        )

        // ---------- 8. 清理临时数据 ----------
        await orders.deleteMany({ demo: true })
        console.log('=== 8. 清理完成：orders 回到', await orders.countDocuments(), '条（init 的 12 笔）===')
    })
})().catch(fail)
