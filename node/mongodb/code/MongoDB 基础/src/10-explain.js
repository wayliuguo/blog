// 10-explain.js：explain('executionStats')——一条查询的体检报告
// 前提：先跑 npm run init；本脚本同样临时插 600 笔 demo 订单让数字有区分度，跑完删掉
// 运行： npm run explain
const { withDb, fail } = require('./lib')

// 把最该看的三个数字抽出来，方便逐条对照
async function show(label, cursor) {
    const p = await cursor.explain('executionStats')
    const st = p.queryPlanner.winningPlan
    const inner = st.inputStage ? st.inputStage.stage : ''
    const s = p.executionStats
    console.log(
        '  ' + label.padEnd(28),
        'stage =',
        (st.stage + (inner ? '/' + inner : '')).padEnd(16),
        'docsExamined =',
        String(s.totalDocsExamined).padEnd(5),
        'nReturned =',
        s.nReturned,
        '（' + (s.totalDocsExamined > s.nReturned ? '扫得比返回多 → 还有优化空间' : '基本贴住命中行数') + '）'
    )
}

;(async () => {
    await withDb(async db => {
        const users = db.collection('users')
        const orders = db.collection('orders')

        // 临时造量（与 09-index.js 同款做法）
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
        console.log('（临时插 600 笔 demo 订单，当前 orders =', await orders.countDocuments(), '条）')
        console.log('')

        // ---------- 1. explain 的三个关键数字 ----------
        console.log('=== 1. explain("executionStats")：一条查询的执行计划 ===')
        const plan = await orders.find({ user_id: uids[0] }).explain('executionStats')
        console.log(
            '  winningPlan.stage                  =',
            plan.queryPlanner.winningPlan.stage,
            '（IXSCAN = 走了索引，COLLSCAN = 全集合扫描）'
        )
        console.log(
            '  executionStats.totalDocsExamined   =',
            plan.executionStats.totalDocsExamined,
            '（扫描的文档数，越小越好）'
        )
        console.log('  executionStats.nReturned           =', plan.executionStats.nReturned, '（返回的文档数）')
        console.log('  executionStats.executionTimeMillis =', plan.executionStats.executionTimeMillis, 'ms（执行时间）')
        console.log('  判断标准：docsExamined >> nReturned，说明扫了远多于需要的文档，该补索引或改写法')
        console.log('  注意：executionStats 是真跑一遍查询统计出来的，线上别对大集合随手 explain')

        // ---------- 2. 有索引 vs 无索引，数字摆一起 ----------
        console.log('=== 2. 有索引 vs 无索引 ===')
        await show('user_id 等值（复合索引最左列）', orders.find({ user_id: uids[0] }))
        await show('username 等值（users 无此索引）', users.find({ username: '张三' }))
        await show('balance 范围（users 无此索引）', users.find({ balance: { $gt: 100 } }))
        await show('status 等值（orders 无此索引）', orders.find({ status: 1 }))

        // ---------- 3. 补上索引再看一遍 ----------
        console.log('=== 3. 给 status 补个索引，前后对比 ===')
        await orders.createIndex({ status: 1 })
        await show('status 等值（补索引后）', orders.find({ status: 1 }))
        await orders.dropIndex('status_1')
        console.log('  （演示用的 status 索引已 drop）')

        // ---------- 4. 排查思路 ----------
        console.log('=== 4. 慢查询排查顺序 ===')
        console.log('  ① explain 看 stage：COLLSCAN 就考虑补索引；IXSCAN 但 docsExamined 仍很高，看是不是索引区分度低')
        console.log('  ② 对比 docsExamined 与 nReturned：差距大 = 大量无效扫描')
        console.log('  ③ 按「真实查询」建索引（等值列在前、范围列在后），别按想象建——每个索引都拖慢写入')
        console.log('  ④ 查询本身改写法：函数套索引列、正则包含匹配这类，见 npm run index 的失效场景')

        // 清理临时数据
        await orders.deleteMany({ demo: true })
        console.log('')
        console.log('（清理完成：orders 回到', await orders.countDocuments(), '条）')
    })
})().catch(fail)
