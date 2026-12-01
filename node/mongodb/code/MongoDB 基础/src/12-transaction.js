// 12-transaction.js：多文档事务——扣库存与建订单必须同生共死
// 前提：① 先跑 npm run init；② MongoDB 必须以副本集模式运行（单节点副本集即可，见正文「环境准备」）
//       单机 standalone 的 mongod 会直接拒绝事务——报的是环境限制，不是写法错
// 运行： npm run tx
const { withDb, fail } = require('./lib')

// 一次下单要改两个文档：扣库存 + 建订单，中途失败必须整笔撤销
// 与 mongoose 版的区别：这里的 session 来自原生驱动 client.startSession()，用法完全一致
async function buy(client, db, user_id, productId, amount, failOnCreate = false) {
    const session = client.startSession() // 原生驱动的会话；mongoose 里对应 mongoose.startSession()
    try {
        session.startTransaction()
        // 扣减库存：$inc 原子自增（每一步都带 { session }，漏传就不在事务里）
        await db.collection('products').updateOne({ _id: productId }, { $inc: { stock: -1 } }, { session })
        // 模拟建订单这一步挂了（比如业务校验失败、网络断了）
        if (failOnCreate) {
            throw new Error('建订单失败（模拟）：参数校验没过')
        }
        // 创建订单
        await db
            .collection('orders')
            .insertOne({ user_id, product_id: productId, amount, status: 1, created_at: new Date() }, { session })
        await session.commitTransaction()
        return 'commit'
    } catch (err) {
        await session.abortTransaction()
        return 'rollback：' + err.message
    } finally {
        await session.endSession()
    }
}

;(async () => {
    await withDb(async (db, client) => {
        const products = db.collection('products')
        const orders = db.collection('orders')
        // 实验对象：init 造的「无线蓝牙耳机」（stock=100）+ 张三
        const product = await products.findOne({ name: '无线蓝牙耳机' })
        const zhang = await db.collection('users').findOne({ username: '张三' })
        const ordersBefore = await orders.countDocuments()
        console.log('=== 初始状态 ===')
        console.log('  「', product.name, '」库存 =', product.stock, '，订单数 =', ordersBefore)

        console.log('=== 分支一：正常下单（应 commit）===')
        const r1 = await buy(client, db, zhang._id, product._id, product.price)
        console.log('  结果 =', r1)
        console.log(
            '  库存 =',
            (await products.findOne({ _id: product._id })).stock,
            '，订单数 =',
            await orders.countDocuments(),
            '（扣了 1、多了一笔）'
        )

        console.log('=== 分支二：建订单一步挂掉（应 rollback）===')
        const r2 = await buy(client, db, zhang._id, product._id, product.price, true)
        console.log('  结果 =', r2)
        console.log('  库存 =', (await products.findOne({ _id: product._id })).stock, '（没被多扣 1）')
        console.log('  订单数 =', await orders.countDocuments(), '（没多出一条脏订单）')

        console.log('')
        console.log('结论：会话把「扣库存 + 建订单」绑成一笔事务，中间任一步抛错就整体回滚')
        console.log('注意：事务里的每一步都要带 { session }——漏传的语句不在事务里，等于白开')

        // 还原实验数据：删掉分支一建的订单、库存加回来（init 也可以一键重置）
        await orders.deleteOne({ user_id: zhang._id, product_id: product._id })
        await products.updateOne({ _id: product._id }, { $inc: { stock: 1 } })
        console.log(
            '（已还原：库存 =',
            (await products.findOne({ _id: product._id })).stock,
            '，订单数 =',
            await orders.countDocuments(),
            '——想彻底重置就再跑一次 npm run init）'
        )
    })
})().catch(fail)
