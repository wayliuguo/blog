// server.js：入口——先建数据库连接，成功后再监听端口；失败直接退出，不带病启动
const { connectDb, disconnectDb } = require('./db')
const { createApp } = require('./app')
const { port } = require('./config/env')

async function main() {
    try {
        await connectDb()
    } catch (err) {
        console.error('[server] MongoDB 初始化失败，请检查容器是否在跑、.env 配置是否正确：', err.message)
        process.exit(1)
    }

    const app = createApp()
    app.listen(port, () => {
        console.log(`[server] koa 已启动：http://127.0.0.1:${port}`)
        console.log(
            '[server] 试一试：GET /users ｜ GET /orders?user_id=… ｜ POST /orders ｜ GET /orders/report/monthly'
        )
    })

    // 优雅退出：断开连接再退出进程（CI / Ctrl+C 都走这里）
    for (const signal of ['SIGINT', 'SIGTERM']) {
        process.on(signal, async () => {
            console.log(`[server] 收到 ${signal}，断开数据库连接后退出`)
            await disconnectDb()
            process.exit(0)
        })
    }
}

main()
