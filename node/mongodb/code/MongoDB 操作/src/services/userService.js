// services/userService.js：用户业务规则——存在性判定 404、字段白名单、两条更新路径
const { ObjectId } = require('mongoose').Types
const User = require('../models/user')
const { HttpError } = require('../errors')

// 接口入参里的 _id 先校验格式（基础篇的伏笔：非法字符串会抛 BSONError/CastError，直接 500 冒给用户）
function assertValidId(id) {
    if (!/^[0-9a-f]{24}$/.test(String(id))) {
        throw new HttpError(400, '_id 必须是 24 位十六进制字符串')
    }
}

// 字段白名单：只放行允许修改的列，防止把 balance/status 这类敏感字段从请求体里直接改掉
const UPDATABLE = ['username', 'phone', 'age', 'status']

async function listUsers({ status, limit = 10, after }) {
    const cond = {}
    if (status !== undefined) cond.status = Number(status)
    // 游标分页：after 是上一页最后一条的 _id，$gt 是范围查询，翻多深都一样快
    if (after) {
        assertValidId(after)
        cond._id = { $gt: new ObjectId(after) }
    }
    return User.find(cond).sort({ _id: 1 }).limit(Number(limit))
}

async function getUser(id) {
    assertValidId(id)
    const user = await User.findById(id)
    if (!user) throw new HttpError(404, '用户不存在')
    return user
}

async function createUser(data) {
    // required/enum 在 create 时由 Mongoose 客户端校验（ValidationError → 422）
    // email 重复由服务端唯一索引拦（E11000 → 409）
    return User.create(data)
}

async function updateUser(id, patch) {
    assertValidId(id)
    const user = await User.findById(id)
    if (!user) throw new HttpError(404, '用户不存在')
    // 文档实例路径：save() 会走 Schema 校验；Model 条件更新 updateOne 会绕过校验（见正文对比）
    for (const key of UPDATABLE) {
        if (patch[key] !== undefined) user[key] = patch[key]
    }
    return user.save()
}

async function deleteUser(id) {
    assertValidId(id)
    const { deletedCount } = await User.deleteOne({ _id: new ObjectId(id) })
    if (deletedCount === 0) throw new HttpError(404, '用户不存在') // deletedCount=0 = 目标不存在
}

module.exports = { listUsers, getUser, createUser, updateUser, deleteUser }
