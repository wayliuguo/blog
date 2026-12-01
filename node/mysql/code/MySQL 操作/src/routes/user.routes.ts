import { Router } from 'express'
import * as controller from '../controller/user.controller'

/**
 * routes 层（薄层）：只做 HTTP 动词/路径 → controller 方法的一行一个映射。
 * 不解析参数、不写业务、不碰数据库——那是 controller/service 的职责。
 */
const router = Router()

router.get('/', controller.list) // GET /users
router.get('/:id', controller.getById) // GET /users/:id
router.post('/', controller.create) // POST /users
router.put('/:id', controller.update) // PUT /users/:id
router.delete('/:id', controller.remove) // DELETE /users/:id
router.get('/:id/orders', controller.getOrders) // GET /users/:id/orders

export { router as userRoutes }
