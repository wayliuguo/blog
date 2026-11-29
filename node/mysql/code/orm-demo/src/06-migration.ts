import { bootstrap } from './data-source'

/**
 * 迁移的最小演示：用 QueryRunner 手工执行一次"建表 -> 写数据 -> 放弃改动"。
 * 真实项目用 TypeORM CLI + migration 文件管理（见操作篇「迁移」一节）。
 */
async function main() {
    const ds = await bootstrap()
    const qr = ds.createQueryRunner()

    try {
        await qr.startTransaction()
        await qr.query(
            `CREATE TABLE IF NOT EXISTS migration_demo (
         id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
         name VARCHAR(64) NOT NULL,
         PRIMARY KEY (id)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
        )
        await qr.query(`INSERT INTO migration_demo (name) VALUES ('演示行')`)
        const rows = await qr.query(`SELECT COUNT(*) AS total FROM migration_demo`)
        console.log('事务内 migration_demo 行数:', rows[0].total)

        await qr.rollbackTransaction() // 演示回滚：真实迁移这里是 commitTransaction
        const after = await qr.query(`SELECT COUNT(*) AS total FROM migration_demo`)
        console.log('回滚后行数（CREATE TABLE 是 DDL，不受事务回滚）:', after[0].total)
        await qr.query(`DROP TABLE migration_demo`)
        console.log('演示表已清理')
    } finally {
        await qr.release()
    }
}

main()
    .then(() => process.exit(0))
    .catch(e => {
        console.error(e)
        process.exit(1)
    })
