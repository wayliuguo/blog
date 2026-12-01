// models/user.js：用户模型——字段与《MongoDB 基础》init 的 users 集合一一对应
const mongoose = require('mongoose')

const userSchema = new mongoose.Schema({
    email: { type: String, required: true, unique: true }, // unique 是索引声明，不是校验！重复写入由服务端唯一索引拦（E11000）
    username: { type: String, required: true },
    phone: { type: String, default: '' },
    age: { type: Number, default: 0, min: 0, max: 150 },
    status: { type: Number, enum: [1, 2, 3], default: 1 }, // 1 正常 / 2 冻结 / 3 注销：enum 在客户端拦
    balance: { type: Number, default: 0 },
    created_at: { type: Date, default: Date.now }
})

module.exports = mongoose.model('User', userSchema)
