import * as dotenv from 'dotenv'

/**
 * config 层：环境变量集中读取。
 * dotenv 在这里只执行一次，其他模块一律 import env，不直接摸 process.env，
 * 避免"默认值散落多处、忘了 config 就读不到变量"的问题。
 */
dotenv.config()

export const env = {
    db: {
        host: process.env.DB_HOST ?? '127.0.0.1',
        port: Number(process.env.DB_PORT ?? 3306),
        user: process.env.DB_USER ?? 'root',
        password: process.env.DB_PASSWORD ?? 'root',
        name: process.env.DB_NAME ?? 'mysql_demo'
    },
    /** HTTP 监听端口，默认 3000 */
    port: Number(process.env.PORT ?? 3000)
}
