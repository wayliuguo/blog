import { Router } from 'express'
import * as controller from '../controller/order.controller'

/**
 * routes 层（薄层）：只做 HTTP 动词/路径 → controller 方法的一行一个映射。
 */
const router = Router()

router.get('/report', controller.report) // GET /orders/report（具体路径放前面更清晰）
router.get('/', controller.list) // GET /orders?withUser=1
router.post('/', controller.create) // POST /orders

export { router as orderRoutes }
