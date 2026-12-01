// models/order.js：订单模型——user_id / product_id 是 ObjectId 引用，存的就是普通 ObjectId
const mongoose = require('mongoose')

const orderSchema = new mongoose.Schema({
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    product_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    amount: { type: Number, required: true, min: 0 },
    status: { type: Number, enum: [1, 2, 3], default: 1 },
    created_at: { type: Date, default: Date.now }
})

// 索引声明在 Schema 上、启动时 syncIndexes 同步：索引是 schema 的一部分，跟着代码走
// （与《MongoDB 基础》init 建的 user_id_1_created_at_-1 是同一个，幂等不会重复建）
orderSchema.index({ user_id: 1, created_at: -1 })

module.exports = mongoose.model('Order', orderSchema)
