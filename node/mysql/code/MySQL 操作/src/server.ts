import 'reflect-metadata'
import { dataSource as AppDataSource } from './data-source'
import { createApp } from './app'
import { env } from './config/env'

/** server 层：入口。先建数据库连接池，成功后再监听端口；失败直接退出，不带病启动。 */
async function main() {
    try {
        await AppDataSource.initialize()
        console.log('[server] 数据库连接成功')
    } catch (err) {
        console.error('[server] 数据库初始化失败，请检查 MySQL 容器是否在跑、.env 配置是否正确：', err)
        process.exit(1)
    }
    createApp().listen(env.port, () => {
        console.log(`[server] Express 已启动：http://127.0.0.1:${env.port}`)
    })
}

main()
