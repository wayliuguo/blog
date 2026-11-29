// bootstrap.ts：一次性建库 + 导入 sql/00-schema.sql（本机精简版 PG 没有 psql，用驱动代劳）
// 运行： npm run bootstrap
import 'dotenv/config'
import pg from 'pg'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const host = process.env.PG_HOST || '127.0.0.1'
const port = Number(process.env.PG_PORT || 5432)
const user = process.env.PG_USER || 'postgres'
const password = process.env.PG_PASSWORD || 'postgres'
const db = process.env.PG_DB || 'pg_demo'

async function main() {
    // ① 连维护库 postgres，建业务库（CREATE DATABASE 不能出现在事务/参数化里，用 simple query）
    const admin = new pg.Client({ host, port, user, password, database: 'postgres' })
    await admin.connect()
    try {
        await admin.query(`CREATE DATABASE ${db}`)
        console.log(`CREATE DATABASE ${db} → OK`)
    } catch (e: any) {
        if (e.code === '42P04') console.log(`数据库 ${db} 已存在，跳过建库`)
        else throw e
    }
    await admin.end()

    // ② 连业务库，整体执行 00-schema.sql（simple query protocol 支持多语句）
    const client = new pg.Client({ host, port, user, password, database: db })
    await client.connect()
    const sql = readFileSync(join(__dirname, '../../sql/00-schema.sql'), 'utf-8')
    await client.query(sql)
    const { rows } = await client.query(
        `SELECT (SELECT COUNT(*) FROM users) users, (SELECT COUNT(*) FROM products) products,
                (SELECT COUNT(*) FROM orders) orders, (SELECT COUNT(*) FROM employees) employees,
                (SELECT COUNT(*) FROM jobs) jobs`
    )
    console.log('00-schema.sql 导入完成，各表行数：', rows[0])
    await client.end()
}

main().catch(e => {
    console.error('bootstrap 失败：', e.message)
    process.exit(1)
})
