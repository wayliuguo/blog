// db.js：连接管理——mongoose.connect 是进程级单例，一个应用只有一个连接
const mongoose = require('mongoose')
const { mongoUri } = require('./config/env')

// serverSelectionTimeoutMS 设 3 秒：本机没起 mongod 时快速失败，不带病启动
async function connectDb() {
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 3000 })
    // Schema 里声明的索引（如 email unique）同步到服务端：
    // 唯一索引是异步建的，不等它就接流量，会有一个"重复数据能写进去"的窗口
    await mongoose.syncIndexes()
    console.log('[db] MongoDB 连接成功，索引已同步：', mongoUri)
}

async function disconnectDb() {
    await mongoose.disconnect()
}

// readyState：0 断开 / 1 已连接 / 2 正在连 / 3 正在断——健康检查看它
function isReady() {
    return mongoose.connection.readyState === 1
}

module.exports = { connectDb, disconnectDb, isReady }
