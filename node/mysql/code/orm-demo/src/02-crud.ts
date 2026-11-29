import { bootstrap } from './data-source'
import { User } from './entity/User'

/** Repository CRUD：增删改查的最惯用 API */
async function main() {
    const ds = await bootstrap()
    const repo = ds.getRepository(User)

    // ---------- CREATE：insert 只插入，返回生成结果 ----------
    const email = `orm-demo-${Date.now()}@example.com`
    const result = await repo.insert({
        email,
        username: 'ORM演示用户',
        status: 1
    })
    console.log('insert 受影响行数:', result.identifiers.length, '生成 id:', result.identifiers[0])

    // ---------- READ：findOneBy 等值查询 ----------
    const found = await repo.findOneBy({ email })
    console.log('查到用户:', found?.id, found?.username, '余额', found?.balance)

    // ---------- UPDATE：先查出来改属性，再 save（走乐观锁 version 比对） ----------
    found!.balance = '88.88'
    const saved = await repo.save(found!)
    console.log('save 后余额:', saved.balance, '版本号:', saved.version) // version 1 -> 2

    // update() 是"不查直接改"，适合已知 id 的场景；返回 affected
    const affected = await repo.update({ email }, { status: 2 })
    console.log('update 受影响行数:', affected.affected)

    // ---------- READ 列表：find + 条件对象 ----------
    const frozen = await repo.find({ where: { status: 2 }, take: 3, order: { id: 'DESC' } })
    console.log(
        '冻结用户（前3）:',
        frozen.map(u => u.email)
    )

    // ---------- DELETE：remove 传实体，delete 传条件 ----------
    const removed = await repo.remove(saved)
    console.log('remove 完成（实体 id 仍在内存里）:', removed.email)
    const deleted = await repo.delete({ email })
    console.log('delete 受影响行数:', deleted.affected)
}

main()
    .then(() => process.exit(0))
    .catch(e => {
        console.error(e)
        process.exit(1)
    })
