// controllers/userController.js：解析请求参数 → 调 service → 组装响应与状态码，不写业务
const userService = require('../services/userService')

// GET /users?status=1&limit=3&after=<_id>
async function list(ctx) {
    ctx.body = await userService.listUsers(ctx.query)
}

// GET /users/:id
async function detail(ctx) {
    ctx.body = await userService.getUser(ctx.params.id)
}

// POST /users   body: { email, username, phone?, age?, status? }
async function create(ctx) {
    const user = await userService.createUser(ctx.request.body)
    ctx.status = 201
    ctx.body = user
}

// PUT /users/:id   body: { username?, phone?, age?, status? }（白名单外的字段忽略）
async function update(ctx) {
    ctx.body = await userService.updateUser(ctx.params.id, ctx.request.body)
}

// DELETE /users/:id
async function remove(ctx) {
    await userService.deleteUser(ctx.params.id)
    ctx.status = 204
}

module.exports = { list, detail, create, update, remove }
