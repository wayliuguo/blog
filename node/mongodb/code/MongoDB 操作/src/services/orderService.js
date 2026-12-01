// services/orderService.js：订单业务规则——populate 关联、下单事务、聚合报表
const { ObjectId } = require('mongoose').Types
const mongoose = require('mongoose')
const Order = require('../models/order')
const Product = require('../models/product')
const { HttpError } = require('../errors')

function assertValidId(id) {
    if (!/^[0-9a-f]{24}$/.test(String(id))) {
        throw new HttpError(400, '_id 必须是 24 位十六进制字符串')
    }
}

// 订单列表：populate 把 user_id 换成用户文档（字段裁剪到 username/email）
// populate 的本质是「再发一次查询」，但 mongoose 对一页订单是按 $in 批量查的，不是逐条 N+1
async function listOrders({ user_id, limit = 10 }) {
    const cond = {}
    if (user_id) {
        assertValidId(user_id)
        cond.user_id = new ObjectId(user_id)
    }
    return Order.find(cond).sort({ created_at: -1, _id: -1 }).limit(Number(limit)).populate('user_id', 'username email')
}

// 下单：扣库存 + 建订单必须同生共死（多文档事务）
// 防超卖的关键是把「库存够不够」写进更新条件：stock >= quantity 命中 0 条 = 库存不足，事务里直接抛错回滚
async function createOrder({ user_id, product_id, quantity = 1 }) {
    assertValidId(user_id)
    assertValidId(product_id)
    const uid = new ObjectId(user_id)
    const pid = new ObjectId(product_id)

    const session = await mongoose.startSession()
    try {
        session.startTransaction()
        // ① 扣库存：条件里带 stock >= quantity，原子防超卖
        const dec = await Product.updateOne(
            { _id: pid, stock: { $gte: quantity } },
            { $inc: { stock: -quantity } },
            { session }
        )
        if (dec.matchedCount === 0) {
            throw new HttpError(409, '库存不足（或商品不存在）') // 抛错 → 下面的 abort 把已做的动作全部回滚
        }
        // ② 按商品价算金额（同一 session 里读，保证和扣的是同一个版本）
        const product = await Product.findById(pid).session(session)
        // ③ 建订单：每一步都带 { session }，漏传的语句不在事务里
        const [order] = await Order.create(
            [{ user_id: uid, product_id: pid, amount: product.price * quantity, status: 1 }],
            { session }
        )
        await session.commitTransaction()
        return order
    } catch (err) {
        await session.abortTransaction() // 任一步抛错整体回滚：库存不会少、订单不会多
        throw err
    } finally {
        await session.endSession()
    }
}

// 月度报表：$match → $group($month) → $sort，对标 SQL 的 GROUP BY year/month
async function monthlyReport() {
    return Order.aggregate([
        { $match: { status: 1 } },
        {
            $group: {
                _id: { year: { $year: '$created_at' }, month: { $month: '$created_at' } },
                total: { $sum: '$amount' },
                count: { $sum: 1 }
            }
        },
        { $sort: { '_id.year': 1, '_id.month': 1 } }
    ])
}

module.exports = { listOrders, createOrder, monthlyReport }
