import { dataSource as AppDataSource } from '../data-source'
import { Product } from '../entity/Product'
import { HttpError } from '../middleware/errorHandler'

/** 乐观锁冲突最大重试次数 */
const MAX_RETRY = 3

export async function list(): Promise<Product[]> {
    return AppDataSource.getRepository(Product).find({ order: { id: 'ASC' } })
}

/**
 * 乐观锁扣库存（CAS：Compare-And-Swap）：
 *   1. 读快照：SELECT stock, version
 *   2. 带版本写：UPDATE ... SET stock = stock + delta, version = version + 1
 *              WHERE id = ? AND version = 快照里的 version
 *   3. affected = 0 → 说明读快照之后有其他请求先把 version 改掉了 → 拿新快照重试（最多 3 次）
 * 与悲观锁（SELECT ... FOR UPDATE 长期锁行）相比，乐观锁不加锁，
 * 适合冲突少、读多的场景；重试耗尽说明并发极高，返回 409 让客户端稍后再试。
 */
export async function updateStock(id: number, delta: number) {
    const repo = AppDataSource.getRepository(Product)

    for (let attempt = 1; attempt <= MAX_RETRY; attempt++) {
        // 1. 读快照
        const product = await repo.findOne({
            where: { id: String(id) },
            select: { id: true, stock: true, version: true }
        })
        if (!product) throw new HttpError(404, `商品不存在: id=${id}`)

        // 库存扣成负数是业务错，直接 400，不参与重试
        const newStock = product.stock + delta
        if (newStock < 0) {
            throw new HttpError(400, `库存不足：当前 ${product.stock}，扣 ${-delta} 会变成负数`)
        }

        // 2. 带版本写（delta 已在 controller 校验为整数，可安全拼进表达式）
        const result = await repo
            .createQueryBuilder()
            .update(Product)
            .set({ stock: () => `stock + (${delta})`, version: () => 'version + 1' })
            .where('id = :id AND version = :version', { id, version: product.version })
            .execute()

        // 3. affected > 0 说明 CAS 成功；= 0 说明 version 已被别人改掉，循环拿新快照重试
        if (result.affected && result.affected > 0) {
            return { id, stock: newStock, version: product.version + 1, attempts: attempt }
        }
    }
    throw new HttpError(409, `并发冲突：乐观锁重试 ${MAX_RETRY} 次仍失败，请稍后重试`)
}
