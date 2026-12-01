import { Router } from 'express'
import * as controller from '../controller/product.controller'

/**
 * routes 层（薄层）：只做 HTTP 动词/路径 → controller 方法的一行一个映射。
 */
const router = Router()

router.get('/', controller.list) // GET /products
router.put('/:id/stock', controller.updateStock) // PUT /products/:id/stock

export { router as productRoutes }
