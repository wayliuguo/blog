// controllers/orderController.js：解析请求参数 → 调 service → 组装响应与状态码，不写业务
const orderService = require('../services/orderService')

// GET /orders?user_id=<id>&limit=10
async function list(ctx) {
    ctx.body = await orderService.listOrders(ctx.query)
}

// POST /orders   body: { user_id, product_id, quantity? }
async function create(ctx) {
    const order = await orderService.createOrder(ctx.request.body)
    ctx.status = 201
    ctx.body = order
}

// GET /orders/report/monthly
async function monthlyReport(ctx) {
    ctx.body = await orderService.monthlyReport()
}

module.exports = { list, create, monthlyReport }
