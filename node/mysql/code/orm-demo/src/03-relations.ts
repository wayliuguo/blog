import { In } from 'typeorm'
import { bootstrap } from './data-source'
import { Order } from './entity/Order'
import { OrderItem } from './entity/OrderItem'
import { User } from './entity/User'

/** 关联加载：relations 一次 JOIN 带全，避免手写 JOIN，也避免 N+1 */
async function main() {
    const ds = await bootstrap()
    const orders = ds.getRepository(Order)
    const users = ds.getRepository(User)

    // ---------- N:1：订单带上下单用户（一条 JOIN 完成） ----------
    const withUser = await orders.find({
        relations: { user: true },
        take: 3,
        order: { id: 'ASC' }
    })
    for (const o of withUser) {
        console.log(`订单 ${o.id} 金额 ${o.amount} => 用户 ${o.user?.username}`)
    }

    // ---------- 1:N：用户带上他的订单 ----------
    const firstUser = await users.findOneByOrFail({ id: withUser[0].user!.id })
    const hisOrders = await orders.find({
        where: { userId: firstUser.id },
        order: { createdAt: 'DESC' },
        take: 5
    })
    console.log(
        `用户 ${firstUser.username} 最近订单:`,
        hisOrders.map(o => `${o.id}(${o.amount})`)
    )

    // ---------- 两层关联：明细 -> 商品（JOIN 链） ----------
    const withItems = await orders.findOne({
        where: { id: withUser[0].id },
        relations: { items: { product: true } }
    })
    console.log('订单明细:', withItems?.items?.map((i: OrderItem) => `${i.product?.name} x${i.quantity}`))

    // ---------- 反例提示：循环里逐条查（N+1） ----------
    // 不要：for (const id of ids) await repo.findOneBy({ id })
    // 要：await repo.find({ where: { id: In(ids) } }) 一次带回
    const ids = hisOrders.slice(0, 3).map(o => o.userId)
    const batch = await users.find({ where: { id: In(ids) } })
    console.log(`In 批量查 ${ids.length} 个用户，一次查询返回 ${batch.length} 行`)
}

main()
    .then(() => process.exit(0))
    .catch(e => {
        console.error(e)
        process.exit(1)
    })
