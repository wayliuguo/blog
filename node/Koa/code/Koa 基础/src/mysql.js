// Koa + mysql2：连接池、预处理、以及洋葱模型最擅长的"事务包裹"
// 运行：npm run mysql（需要本机 3306 有 MySQL，root/root；脚本自己建表、自己清理）
const mysql = require('mysql2/promise')
const Koa = require('koa')

async function main() {
    const pool = mysql.createPool({
        host: '127.0.0.1',
        user: 'root',
        password: 'root',
        database: 'mysql_demo',
        waitForConnections: true,
        connectionLimit: 5
    })

    // 0. 准备演示表（幂等）
    await pool.query(`DROP TABLE IF EXISTS koa_users`)
    await pool.query(`
        CREATE TABLE koa_users (
            id INT PRIMARY KEY AUTO_INCREMENT,
            name VARCHAR(50) NOT NULL,
            balance DECIMAL(10, 2) NOT NULL DEFAULT 0
        ) ENGINE=InnoDB
    `)
    await pool.query(`INSERT INTO koa_users (name, balance) VALUES ('alice', 100), ('bob', 50)`)

    const app = new Koa()
    app.use(require('koa-body').koaBody()) // 解析 JSON 请求体（Koa 不内置，Express 的 express.json 对应物）

    // 洋葱模型的本领：一个中间件包住所有路由——进内层之前开事务，出内层之后提交/回滚
    // Express 要做到同样的事，得把 next 手工包进 Promise，Koa 天然支持
    app.use(async (ctx, next) => {
        if (ctx.method !== 'POST' || !ctx.path.startsWith('/transfer')) return next() // 非转账不进事务
        const conn = await pool.getConnection()
        try {
            await conn.beginTransaction()
            ctx.state.tx = conn // 把事务连接递给内层
            await next()
            await conn.commit()
            console.log(`[tx] ${ctx.path} 提交`)
        } catch (err) {
            await conn.rollback()
            console.log(`[tx] ${ctx.path} 回滚: ${err.message}`)
            ctx.status = 409
            ctx.body = { code: 'CONFLICT', message: err.message }
        } finally {
            conn.release()
        }
    })

    // 业务路由只管拿 ctx.state.tx 执行 SQL，事务的生命周期由外层统一掌控
    app.use(async ctx => {
        if (ctx.path === '/transfer' && ctx.method === 'POST') {
            const { from, to, amount } = ctx.request.body
            const conn = ctx.state.tx
            const [r1] = await conn.execute('UPDATE koa_users SET balance = balance - ? WHERE name = ?', [amount, from])
            if (r1.affectedRows === 0) throw new Error(`付款方 ${from} 不存在`)
            const [r2] = await conn.execute('UPDATE koa_users SET balance = balance + ? WHERE name = ?', [amount, to])
            if (r2.affectedRows === 0) throw new Error(`收款方 ${to} 不存在`) // 不检查的话这笔钱就凭空蒸发了
            ctx.body = { ok: true, from, to, amount }
        } else if (ctx.path === '/users') {
            const [rows] = await pool.query('SELECT name, balance FROM koa_users ORDER BY id')
            ctx.body = rows
        } else {
            ctx.status = 404
        }
    })

    // 失败演示：转给不存在的账户 carol → 抛错 → 外层回滚
    await request(app, 'POST', '/transfer', { from: 'alice', to: 'bob', amount: 30 })
    await request(app, 'POST', '/transfer', { from: 'alice', to: 'carol', amount: 30 })

    const [rows] = await pool.query('SELECT name, balance FROM koa_users ORDER BY id')
    console.log('最终余额:', JSON.stringify(rows.map(u => `${u.name}=${u.balance}`)))

    await pool.end()
}

// 自打请求的最小工具（复用 node:http）
const http = require('node:http')
function request(app, method, path, body) {
    return new Promise(resolve => {
        const server = app.listen(0, async () => {
            const { port } = server.address()
            const req = http.request(
                {
                    host: '127.0.0.1',
                    port,
                    method,
                    path: body ? path : path,
                    headers: body ? { 'Content-Type': 'application/json' } : {}
                },
                res => {
                    let chunks = ''
                    res.on('data', c => (chunks += c))
                    res.on('end', () => {
                        console.log(`  ${method} ${path} → ${res.statusCode} ${chunks}`)
                        server.close()
                        resolve()
                    })
                }
            )
            if (body) req.write(JSON.stringify(body))
            req.end()
        })
    })
}

main().catch(err => {
    console.error(err)
    process.exit(1)
})
