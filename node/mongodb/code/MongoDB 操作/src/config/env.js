// config/env.js：环境变量集中读取
// dotenv 只在这里执行一次，其他模块一律 import 这个 env，不直接摸 process.env，
// 避免"默认值散落多处、忘了 config 就读不到变量"的问题
require('dotenv').config()

module.exports = {
    mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/mongo_demo',
    /** HTTP 监听端口，默认 3001（避开本机常见的 3000） */
    port: Number(process.env.PORT || 3001)
}
