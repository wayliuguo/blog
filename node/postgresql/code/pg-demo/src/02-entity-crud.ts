// 02-entity-crud.ts：实体映射与 CRUD
// 运行： npm run entity
import 'dotenv/config'
import { AppDataSource } from './data-source'
import { User } from './entity/User'
import { Product } from './entity/Product'
import { Job } from './entity/Job'

async function main() {
    const ds = AppDataSource
    await ds.initialize()
    const repo = ds.getRepository(User)
    const prodRepo = ds.getRepository(Product)
    const jobRepo = ds.getRepository(Job)

    console.log('=== 1. 插入与自增主键 ===')
    const inserted = await repo.insert({
        name: 'frank',
        email: 'frank@demo.com',
        level: 2
    })
    const newId = inserted.generatedMaps[0].id as number
    console.log('  insert 后 generatedMaps[0].id =', newId, '（SERIAL 主键回填）')

    console.log('=== 2. numeric 是字符串 ===')
    const p1 = await prodRepo.findOneByOrFail({ id: 1 })
    console.log(
        '  price 类型 =',
        typeof p1.price,
        ' 值 =',
        p1.price,
        '（PG NUMERIC → string，防浮点误差；要算术就 Number() 或 SQL 里算）'
    )
    console.log('  tags =', p1.tags, '（TEXT[] 直接是 string[]，array: true 的映射）')

    console.log('=== 3. 条件更新：WHERE 没写好会全表更新 ===')
    const upd = await prodRepo.update({ id: 1 }, { stock: 480 })
    console.log('  update({ id: 1 }) → affected =', upd.affected, '（条件更新才是安全姿势）')

    console.log('=== 4. jsonb 读写 ===')
    const job = await jobRepo.findOneByOrFail({ id: 1 })
    console.log('  payload =', JSON.stringify(job.payload), '（jsonb → 对象，驱动自动解析）')
    const updJob = await jobRepo.update({ id: 1 }, { payload: { ...job.payload, retried: true } })
    console.log('  改 payload 后 affected =', updJob.affected, '（jsonb 整体覆盖写，要增量得用 jsonb_set SQL）')

    console.log('=== 5. 删除与 upsert ===')
    const del = await repo.delete({ id: newId })
    console.log('  delete({ id }) → affected =', del.affected)

    // ON CONFLICT 幂等写入：TypeORM 用 orUpdate 生成 ON CONFLICT ... DO UPDATE
    // 注意冲突列必须有唯一约束——email 是 UNIQUE 的，name 不是
    await repo
        .createQueryBuilder()
        .insert()
        .into(User)
        .values({ name: 'grace', email: 'grace@demo.com', level: 1 })
        .orUpdate(['level'], ['email'])
        .execute()
    const dup = await repo
        .createQueryBuilder()
        .insert()
        .into(User)
        .values({ name: 'grace', email: 'grace@demo.com', level: 3 })
        .orUpdate(['level'], ['email'])
        .returning(['id', 'level'])
        .execute()
    console.log(
        '  orUpdate（ON CONFLICT (email)）第二次写入 → raw =',
        JSON.stringify(dup.raw),
        '（同 email 再插，变成更新而不是唯一约束报错）'
    )

    await repo.delete({ email: 'grace@demo.com' })
    await ds.destroy()
}

main().catch(e => {
    console.error('运行失败：', e.message)
    process.exit(1)
})
