// 06-migration.ts：迁移（TypeORM migration）
// 运行： npm run migration
// 本机精简版 PG 没有 CLI 的完整环境，直接用 DataSource API 跑迁移：runMigrations / undoLastMigration
import 'dotenv/config'
import 'reflect-metadata'
import { MigrationInterface, QueryRunner, DataSource } from 'typeorm'
import { AppDataSource } from './data-source'
import { Product } from './entity/Product'

// 迁移 001：给 products 加 remark 列（up 加 down，可逆）
export class AddRemark1764300000000 implements MigrationInterface {
    async up(runner: QueryRunner): Promise<void> {
        await runner.query(`ALTER TABLE products ADD COLUMN remark TEXT NOT NULL DEFAULT ''`)
    }
    async down(runner: QueryRunner): Promise<void> {
        await runner.query(`ALTER TABLE products DROP COLUMN remark`)
    }
}

async function showColumn(ds: DataSource, label: string) {
    const has = await ds.query(
        `SELECT COUNT(*)::int AS n FROM information_schema.columns
         WHERE table_name = 'products' AND column_name = 'remark'`
    )
    console.log(`  ${label}：products.remark 存在 = ${has[0].n > 0}`)
}

async function main() {
    const ds = AppDataSource
    // migrations 注册进 DataSource；synchronize 必须保持 false
    ds.setOptions({ migrations: [AddRemark1764300000000] } as never)
    await ds.initialize()

    console.log('=== 1. migrate:run ===')
    const hasBefore = await ds.query(
        `SELECT COUNT(*)::int AS n FROM information_schema.columns
         WHERE table_name = 'products' AND column_name = 'remark'`
    )
    console.log('  执行前 remark 存在 =', hasBefore[0].n > 0)
    const ran = await ds.runMigrations({ transaction: 'each' })
    console.log(
        '  本次执行的迁移 =',
        ran.map(m => m.name)
    )
    await showColumn(ds, '执行后')

    console.log('=== 2. migrations 表 ===')
    const logged = await ds.query(`SELECT id, name, timestamp FROM migrations ORDER BY id DESC LIMIT 1`)
    console.log('  ', logged[0], '（跑过的迁移都会记档，这就是"可审计"的来源）')

    console.log('=== 3. 回滚：undoLastMigration ===')
    await ds.undoLastMigration()
    await showColumn(ds, '回滚后')
    // 回滚后 migrations 表里的记录也被删掉；重新 up 恢复，方便后续章节演示
    await ds.runMigrations({ transaction: 'each' })
    await showColumn(ds, '重新 run 后')

    console.log('=== 4. synchronize:false 的纪律 ===')
    const p = await ds.getRepository(Product).findOneByOrFail({ id: 1 })
    console.log('  实体照常读写 =', p.name, '——表结构变更只进迁移文件，代码 review 能看到每一列的前世今生')

    await ds.destroy()
}

main().catch(e => {
    console.error('运行失败：', e.message)
    process.exit(1)
})
