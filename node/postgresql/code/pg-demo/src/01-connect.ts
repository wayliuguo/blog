// 01-connect.ts：DataSource 初始化与连接管理
// 运行： npm run connect
import 'dotenv/config'
import { AppDataSource } from './data-source'

async function main() {
    // ① 初始化：读 .env、注册实体、建连接池（poolSize 在 data-source.ts 里配）
    const ds = AppDataSource
    await ds.initialize()
    console.log('=== 1. 初始化 DataSource ===')
    console.log('  initialized =', ds.isInitialized, '（重复 initialize 会抛 AlreadyInitialized）')

    // ② 环境自检：版本、库、编码
    console.log('=== 2. 环境自检 ===')
    const info = await ds.query(`SELECT version() AS v, current_database() AS db`)
    console.log('  version =', (info[0].v as string).split(' ').slice(0, 2).join(' '), ' database =', info[0].db)

    // ③ 连接池：从池里借一次查询，池子在 DataSource 内部维护
    console.log('=== 3. 连接池 ===')
    const rows = await ds.query(`SELECT COUNT(*)::int AS n FROM products`)
    console.log('  products 行数 =', rows[0].n, '（驱动返回 int4 就是 number；numeric/bigint 才是 string，见 02 篇）')

    // ④ 销毁：关掉所有池连接，进程才能干净退出
    await ds.destroy()
    console.log('=== 4. destroy ===')
    console.log('  initialized =', ds.isInitialized, '（再发查询会抛 EntityMetadataNotFound / NotConnected）')
}

main().catch(e => {
    console.error('运行失败：', e.message)
    process.exit(1)
})
