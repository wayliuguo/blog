// init.js：初始化演示数据（本工程唯一的造数脚本）
// 数据与《MySQL 进阶》mysql_demo 库的 users / products / orders 一一对应（字段与取值同款），
// 方便两篇对照学习：MySQL 的「行」在 MongoDB 里就是「文档」，orders.user_id 从整数外键换成 ObjectId 引用。
// 幂等：先 drop 三个集合（连索引一起清掉），再建索引、插数据，跑偏了重跑一次即可
// 运行： npm run init
const { withDb, fail } = require('./lib')

// 与 mysql_demo.users 的 5 行一致（去掉自增 id 与乐观锁 version：MongoDB 用 _id，本篇不演示乐观锁）
const USERS = [
    {
        email: 'zhangsan@example.com',
        username: '张三',
        phone: '13800138000',
        age: 28,
        status: 1,
        balance: 1000.0,
        created_at: new Date('2024-01-01T09:00:00')
    },
    {
        email: 'lisi@example.com',
        username: '李四',
        phone: '13912345678',
        age: 25,
        status: 1,
        balance: 500.0,
        created_at: new Date('2024-01-01T09:00:00')
    },
    {
        email: 'wangwu@example.com',
        username: '王五',
        phone: '13787654321',
        age: 32,
        status: 1,
        balance: 300.0,
        created_at: new Date('2024-01-01T09:00:00')
    },
    {
        email: 'zhaoliu@example.com',
        username: '赵六',
        phone: '13611112222',
        age: 41,
        status: 2,
        balance: 200.0,
        created_at: new Date('2024-01-01T09:00:00')
    }, // status=2 冻结：给条件过滤当对照组
    {
        email: 'qianqi@example.com',
        username: '钱七',
        phone: '13533334444',
        age: 19,
        status: 1,
        balance: 0.0,
        created_at: new Date('2024-01-01T09:00:00')
    } // 零余额、无订单：给「关联不到」当对照
]

// 与 mysql_demo.products 的 5 行一致：商品 1 的 stock=100 是「事务扣库存」的实验基数
const PRODUCTS = [
    { name: '无线蓝牙耳机', price: 199.0, stock: 100 },
    { name: '机械键盘', price: 399.0, stock: 50 },
    { name: 'USB-C 充电线', price: 29.9, stock: 200 },
    { name: '笔记本电脑支架', price: 89.0, stock: 80 },
    { name: '鼠标垫', price: 19.9, stock: 150 }
]

// 与 mysql_demo.orders 的 12 行一致：1~3 月各若干笔，给「按月聚合」与「用户消费排行」用
// user_id 在 MySQL 里是 1/2/3（张三/李四/王五），这里换成对应用户文档的 _id
const ORDERS = [
    { user: 0, amount: 99.9, status: 1, created_at: new Date('2024-01-15T10:00:00') },
    { user: 0, amount: 199.0, status: 1, created_at: new Date('2024-02-20T14:30:00') },
    { user: 0, amount: 299.5, status: 1, created_at: new Date('2024-03-10T09:15:00') },
    { user: 1, amount: 59.9, status: 1, created_at: new Date('2024-01-25T16:00:00') },
    { user: 1, amount: 129.0, status: 1, created_at: new Date('2024-02-18T11:00:00') },
    { user: 2, amount: 499.0, status: 1, created_at: new Date('2024-03-05T08:00:00') },
    { user: 0, amount: 599.0, status: 1, created_at: new Date('2024-01-05T10:00:00') },
    { user: 1, amount: 320.0, status: 1, created_at: new Date('2024-01-15T14:30:00') },
    { user: 2, amount: 780.0, status: 1, created_at: new Date('2024-02-10T09:00:00') },
    { user: 0, amount: 450.0, status: 1, created_at: new Date('2024-02-20T11:00:00') },
    { user: 1, amount: 1200.0, status: 1, created_at: new Date('2024-03-05T08:30:00') },
    { user: 2, amount: 650.0, status: 1, created_at: new Date('2024-03-18T16:00:00') }
]

;(async () => {
    await withDb(async db => {
        // ---------- 1. 清场：drop 连索引一起删，保证每次 init 的结果完全一致 ----------
        // 除了三个业务集合，顺手清掉旧版教程脚本留下的遗留集合（access_logs / logs_日期 / posts / system.profile）
        console.log('=== 1. 清场：drop users / products / orders ===')
        const legacy = (await db.listCollections().toArray())
            .map(c => c.name)
            .filter(n => n === 'access_logs' || n === 'posts' || n === 'system.profile' || n.startsWith('logs_'))
        for (const name of ['users', 'products', 'orders', ...legacy]) {
            const ok = await db.dropCollection(name).catch(() => false)
            console.log('  drop', name, ok ? '（已删掉旧集合）' : '（本来就不存在，跳过）')
        }

        // ---------- 2. 建索引：对应 MySQL 的 UNIQUE KEY uq_email 与 KEY idx_user_created ----------
        console.log('=== 2. 建索引（对应 MySQL 的建表语句）===')
        const users = db.collection('users')
        const orders = db.collection('orders')
        // email 唯一索引 ↔ MySQL：UNIQUE KEY uq_email (email)
        await users.createIndex({ email: 1 }, { unique: true })
        // 复合索引 ↔ MySQL：KEY idx_user_created (user_id, created_at)
        // 「某用户的历史订单」= user_id 等值 + created_at 排序，一个复合索引全包；降序方便「最近订单在前」
        await orders.createIndex({ user_id: 1, created_at: -1 })
        // products 刻意不建二级索引：stock 区分度低且更新频繁，和 mysql_demo 的设计一致
        console.log(
            '  users  索引 →',
            (await users.indexes()).map(i => i.name + (i.unique ? ' (unique)' : '')).join('、')
        )
        console.log('  orders 索引 →', (await orders.indexes()).map(i => i.name).join('、'))

        // ---------- 3. 插入演示数据（值与 mysql_demo 一一对应）----------
        console.log('=== 3. 插入演示数据 ===')
        const insertedUsers = await users.insertMany(USERS)
        const ids = Object.values(insertedUsers.insertedIds) // 位置序 = USERS 数组序：0=张三 1=李四 2=王五 3=赵六 4=钱七
        console.log(
            '  users 插入',
            Object.keys(insertedUsers.insertedIds).length,
            '人 →',
            USERS.map((u, i) => `${u.username} = ${ids[i]}`).join('、')
        )

        await db.collection('products').insertMany(PRODUCTS)
        await orders.insertMany(ORDERS.map(({ user, ...rest }) => ({ ...rest, user_id: ids[user] })))
        console.log('  products 插入 5 件，orders 插入 12 笔（user_id 指向上面这些 _id）')

        // ---------- 4. 校验（对齐 MySQL 进阶「校验」小节的预期值）----------
        console.log('=== 4. 校验 ===')
        console.log(
            '  users =',
            await users.countDocuments(),
            '，products =',
            await db.collection('products').countDocuments(),
            '，orders =',
            await orders.countDocuments(),
            '（预期 5 / 5 / 12）'
        )
        const sample = await users.findOne({ username: '张三' })
        console.log('  张三的文档 →', JSON.stringify({ ...sample, _id: sample._id.toString() }))
        console.log('  对照：MySQL 里是一行(id=1, balance=1000.00...)，MongoDB 里是一个文档，字段一一对应')

        console.log('')
        console.log('初始化完成。之后可以跑：npm run query / index / explain / aggregate-rank / transaction')
        console.log('（transaction 需要 MongoDB 以副本集模式运行，见正文「环境准备」）')
    })
})().catch(fail)
