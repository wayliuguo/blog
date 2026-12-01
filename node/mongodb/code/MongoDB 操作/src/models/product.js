// models/product.js：商品模型——字段与《MongoDB 基础》init 的 products 集合一一对应
const mongoose = require('mongoose')

const productSchema = new mongoose.Schema({
    name: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    stock: { type: Number, required: true, min: 0 } // 下单事务的扣减字段
})

module.exports = mongoose.model('Product', productSchema)
