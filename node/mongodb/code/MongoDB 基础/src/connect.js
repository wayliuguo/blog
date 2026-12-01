// connect.js：连接、ping 与集合操作
// mongosh 里的 db 对象，在驱动里就是 client.db('库名')；集合也从 db.xxx 变成 db.collection('xxx')
// 运行： npm run connect
const { URI, DB_NAME, withDb, fail } = require('./lib')

;(async () => {
    await withDb(async db => {
        // 连接：驱动是懒连接，connect() 之后才真正握手
        console.log('  连接串 =', URI, '（库 =', DB_NAME + '）')
        const pong = await db.command({ ping: 1 })
        console.log('  ping 结果 ok =', pong.ok, '（副本集模式下返回里还带 $clusterTime，这里只看 ok）')

        // 集合操作：mongosh 的 db.getCollectionNames() ↔ db.listCollections()
        const before = await db.listCollections().toArray()
        console.log('  当前集合数 =', before.length, '→', before.map(c => c.name).join('、') || '（空库）')

        // createCollection：集合已存在会报 NamespaceExists(48)，这也是「集合是否已存在」的判据
        if (!before.some(c => c.name === 'demo_tmp')) {
            await db.createCollection('demo_tmp')
        }
        console.log('  建完 demo_tmp 后集合数 =', (await db.listCollections().toArray()).length)

        // drop：删集合连索引一起删，比逐条 deleteMany 快得多（日志分表靠的就是它）
        await db.collection('demo_tmp').drop()
        console.log('  drop(demo_tmp) 之后集合数 =', (await db.listCollections().toArray()).length)

        // 驱动的数据库对象上还能直接跑命令，相当于 mongosh 的 db.runCommand
        const info = await db.admin().serverInfo()
        console.log('  MongoDB 版本 =', info.version, '（mongosh 的 db.version() 同源）')
    })
})().catch(fail)
