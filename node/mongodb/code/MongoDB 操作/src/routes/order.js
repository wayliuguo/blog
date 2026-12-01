// routes/order.js：薄层——HTTP 动词/路径 → controller 方法，一行一个映射
const Router = require('@koa/router')
const ctrl = require('../controllers/orderController')

const router = new Router({ prefix: '/orders' })

router.get('/', ctrl.list) // ?user_id=<id>&limit=10（populate 用户）
router.post('/', ctrl.create) // 下单（事务：扣库存 + 建订单）
router.get('/report/monthly', ctrl.monthlyReport) // 月度消费报表（聚合）

module.exports = router
