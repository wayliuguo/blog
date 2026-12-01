// routes/user.js：薄层——HTTP 动词/路径 → controller 方法，一行一个映射
const Router = require('@koa/router')
const ctrl = require('../controllers/userController')

const router = new Router({ prefix: '/users' })

router.get('/', ctrl.list) // ?status=1&limit=3&after=<_id>（游标分页）
router.get('/:id', ctrl.detail)
router.post('/', ctrl.create)
router.put('/:id', ctrl.update)
router.delete('/:id', ctrl.remove)

module.exports = router
