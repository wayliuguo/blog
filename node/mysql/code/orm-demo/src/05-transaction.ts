import { bootstrap } from './data-source'
import { BalanceLog } from './entity/BalanceLog'
import { Product } from './entity/Product'
import { User } from './entity/User'

/** 事务与锁：transaction() 回调、悲观锁 pessimistic_write、乐观锁 @VersionColumn */
async function main() {
    const ds = await bootstrap()

    // ---------- 事务一：转账（扣余额 + 记流水，要么都成要么都不成） ----------
    await ds.transaction(async manager => {
        const user = await manager.findOneByOrFail(User, { id: '1' })
        user.balance = String(Number(user.balance) - 50)
        await manager.save(user) // 事务内 save：manager 与外层共享同一个连接
        await manager.insert(BalanceLog, {
            userId: user.id,
            changeAmount: '-50.00',
            type: 'pay'
        })
        console.log('转账事务已提交: 用户1 余额', user.balance)
    })
    // 中途任何一步抛错，上面所有写入一起回滚——对照进阶篇 ACID 一节

    // ---------- 事务二：悲观锁扣库存（FOR UPDATE 的 ORM 写法） ----------
    await ds.transaction(async manager => {
        // pessimistic_write 会给命中行加排他锁：并发下其他事务拿不到锁会等待
        const product = await manager.findOne(Product, {
            where: { id: '1' },
            lock: { mode: 'pessimistic_write' }
        })
        if (!product || product.stock < 1) {
            throw new Error('售罄')
        }
        product.stock -= 1
        await manager.save(product)
        console.log('悲观锁扣库存成功: 商品1 剩余', product.stock)
    })

    // ---------- 事务三：乐观锁（条件更新 WHERE version = 旧值） ----------
    // 两个"并发请求"基于同一快照改同一行：第一个提交成功，第二个 version 不匹配 affected=0。
    // save() 里的 @VersionColumn 会自动维护 version 递增（见 02-crud），但显式的条件更新才是防并发覆盖的关键。
    const productRepo = ds.getRepository(Product)
    const snapshot = (await productRepo.findOneByOrFail({ id: '2' })).version // 两个请求共用的旧版本
    const r1 = await productRepo
        .createQueryBuilder()
        .update(Product)
        .set({ stock: () => 'stock - 1', version: snapshot + 1 })
        .where('id = :id AND version = :version', { id: '2', version: snapshot })
        .execute()
    console.log(`请求1 条件更新 affected=${r1.affected}（成功，version ${snapshot} -> ${snapshot + 1}）`)
    const r2 = await productRepo
        .createQueryBuilder()
        .update(Product)
        .set({ stock: () => 'stock - 1', version: snapshot + 1 })
        .where('id = :id AND version = :version', { id: '2', version: snapshot })
        .execute()
    console.log(
        r2.affected === 0
            ? `请求2 条件更新 affected=0（乐观锁生效：version 已变，需重读最新数据再重试）`
            : '请求2 意外成功'
    )
}

main()
    .then(() => process.exit(0))
    .catch(e => {
        console.error(e)
        process.exit(1)
    })
