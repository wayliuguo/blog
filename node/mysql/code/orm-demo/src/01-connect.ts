import { bootstrap } from './data-source'

/** 连接与连通性检查：DataSource.initialize() 就是建立连接池的过程 */
async function main() {
    const ds = await bootstrap()
    console.log('已连接:', ds.isInitialized)

    // 最朴素的一条 SQL：不经过实体，直接执行
    const rows: Array<{ one: number }> = await ds.query('SELECT 1 AS one')
    console.log('SELECT 1 =>', rows[0])

    // 确认演示库就绪（数据来自《MySQL 进阶》篇首环境准备）
    const [{ total }] = await ds.query('SELECT COUNT(*) AS total FROM users')
    console.log('users 行数 =>', total)
}

main()
    .then(() => process.exit(0))
    .catch(e => {
        console.error('连接失败:', e.message)
        process.exit(1)
    })
