# MySQL 操作

一次 `GET /users/1/orders` 请求的调用链：

```text
HTTP 请求
   │
   ▼
routes/                # 薄层：HTTP 动词/路径 → controller 方法，一行一个映射
   │
   ▼
controller/            # 解析请求参数 → 调 service → 组装响应与状态码，不写业务
   │
   ▼
service/               # 业务规则：存在性判定 → 404、字段白名单、事务编排
   │
   ▼
entity/ + TypeORM      # 实体类 ↔ 表映射；Repository 把 SQL 封装成方法调用
   │
   ▼
MySQL（mysql_demo 库）  # 既有业务五表，synchronize: false 不自动改表
```

## 连接

DataSource = 连接池 + 实体注册表 + 迁移配置，一个应用只有一个实例。连接参数统一从 config 层读取：

> 摘自 `./code/MySQL 操作/src/config/env.ts`

```ts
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
```

> 摘自 `./code/MySQL 操作/src/data-source.ts`

```ts
import 'reflect-metadata'
import { DataSource } from 'typeorm'
import { env } from './config/env'
import { User } from './entity/User'
import { Product } from './entity/Product'
import { Order } from './entity/Order'
import { OrderItem } from './entity/OrderItem'
import { BalanceLog } from './entity/BalanceLog'
import { DemoNote } from './entity/DemoNote'

/**
 * DataSource = 连接池 + 实体注册表 + 迁移配置，一个应用通常只有一个实例。
 * 连接参数统一从 config/env 读取；表结构已由《进阶篇》建好，这里不再建表。
 * 注意：导出名必须叫 dataSource——这是 TypeORM CLI 的约定，
 * 且本文件只能有这一个 DataSource 导出（多个会导致 CLI 报错）。
 */
export const dataSource = new DataSource({
    type: 'mysql',
    host: env.db.host,
    port: env.db.port,
    username: env.db.user,
    password: env.db.password,
    database: env.db.name,
    // 连接池参数（mysql2 池直通）：按机器与业务压力调，不是越大越好
    poolSize: 10,
    entities: [User, Product, Order, OrderItem, BalanceLog, DemoNote],
    // synchronize 只适合本地调试：生产必须关掉，结构变更一律走迁移（见 migration/ 目录）
    synchronize: false,
    // 迁移文件用 glob：migration:generate 生成的新文件无需手动登记即可被 CLI 发现
    migrations: [__dirname + '/migration/**/*{.ts,.js}'],
    logging: ['error', 'migration']
})
```

三个关键点：

1. **连接池**：`poolSize: 10` 直通底层驱动池。MySQL 的 `max_connections` 是硬上限，池不是越大越好——10~20 起步，压测调
2. **synchronize: false**：TypeORM 能对比实体与表结构自动改表（`synchronize: true`），但生产必须关——一次实体改动可能直接改生产表，结构变更一律走迁移
3. **CLI 约定**：导出名必须叫 `dataSource`，且文件里只能有这一个 DataSource 导出——`typeorm-ts-node-commonjs -d src/data-source.ts` 就靠这个约定找到配置；`migrations` 用 glob 注册，之后 generate 出的新文件无需手动登记

`initialize()` 就是建立连接池的过程，只在启动时调一次，之后 service 层直接 `getRepository()` 用。时机上**先建池，成功后再监听端口**——数据库连不上就退出进程，不带病启动：

> 摘自 `./code/MySQL 操作/src/server.ts`（运行命令：`npm run dev`）

```ts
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
```

验证（启动即验证连接与端口顺序）：

```bash
npm run dev
# → [server] 数据库连接成功
# → [server] Express 已启动：http://127.0.0.1:3000
```

Express 组装在 app 层——json 中间件 → 业务路由 → 404 兜底 → 统一错误处理（`errorHandler` 必须最后注册：HttpError 按自带状态码返回，重复键转 409，其余 500）：

> 摘自 `./code/MySQL 操作/src/app.ts`

```ts
import express, { Request, Response } from 'express'
import { userRoutes } from './routes/user.routes'
import { orderRoutes } from './routes/order.routes'
import { productRoutes } from './routes/product.routes'
import { errorHandler } from './middleware/errorHandler'

/**
 * app 层：Express 组装。
 * 顺序有讲究：json 中间件 → 业务路由 → 404 兜底 → 统一错误处理（必须最后注册）。
 * 各层职责见对应文件头注释。
 */
export function createApp(): express.Express {
    const app = express()

    app.use(express.json())

    app.use('/users', userRoutes)
    app.use('/orders', orderRoutes)
    app.use('/products', productRoutes)

    // 404：没有路由接住的请求统一走这里
    app.use((req: Request, res: Response) => {
        res.status(404).json({ message: `not found: ${req.method} ${req.originalUrl}` })
    })

    // 统一错误处理：HttpError→对应状态码，重复键→409，其余→500（见 middleware/errorHandler.ts）
    app.use(errorHandler)

    return app
}
```

依赖 `typeorm / mysql2 / express / dotenv / reflect-metadata`；装饰器元数据要求 tsconfig 开 `experimentalDecorators` 与 `emitDecoratorMetadata`（工程已配好）。

## 实体与映射

实体类 ↔ 表，属性 ↔ 列。User 一个类覆盖列类型映射、乐观锁、反向关系，先看它与 users 表的对照：

| 属性 | 装饰器 | 列名 | 类型 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `@PrimaryGeneratedColumn` | `id` | `bigint` | 自增主键，驱动返回字符串 |
| `email` | `@Column({ length: 191 })` | `email` | `varchar(191)` | 登录账号，唯一键 `uq_email` |
| `username` | `@Column` | `username` | `varchar(64)` | 显示名 |
| `phone` | `@Column({ nullable: true })` | `phone` | `varchar(20)` | 可空 |
| `age` | `@Column({ nullable: true })` | `age` | `int` | 可空 |
| `status` | `@Column({ default: 1 })` | `status` | `tinyint` | 1=正常 2=冻结 3=注销 |
| `balance` | `@Column` | `balance` | `decimal(10,2)` | 余额，驱动返回字符串 |
| `version` | `@VersionColumn` | `version` | `int` | 乐观锁版本号，save 更新自动 +1 |
| `createdAt` | `@CreateDateColumn({ name: 'created_at' })` | `created_at` | `datetime` | 插入时自动填当前时间 |
| `orders` | `@OneToMany` | —（不落库） | — | 1:N 反向关系，仅用于关联加载 |

> 摘自 `./code/MySQL 操作/src/entity/User.ts`

```ts
import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, VersionColumn } from 'typeorm'
import { Order } from './Order'

@Entity('users', { comment: '用户表' })
export class User {
    @PrimaryGeneratedColumn({ type: 'bigint' })
    id!: string

    /** 登录账号，全局唯一（对应表上的 UNIQUE KEY uq_email） */
    @Column({ type: 'varchar', length: 191 })
    email!: string

    @Column({ type: 'varchar', length: 64 })
    username!: string

    @Column({ type: 'varchar', length: 20, nullable: true })
    phone!: string | null

    @Column({ type: 'int', nullable: true })
    age!: number | null

    /** 1=正常 2=冻结 3=注销 */
    @Column({ type: 'tinyint', default: 1 })
    status!: number

    /** decimal 在驱动层返回字符串，避免浮点精度问题 */
    @Column({ type: 'decimal', precision: 10, scale: 2, default: 0.0 })
    balance!: string

    /** 乐观锁版本号：save 时 TypeORM 自动带 version 条件并 +1 */
    @VersionColumn({ type: 'int', default: 1 })
    version!: number

    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date

    /** 1:N 反向关系，不落库，只做关联加载（GET /users/:id/orders 的预加载靠它） */
    @OneToMany(() => Order, order => order.user)
    orders?: Order[]
}
```

四个容易踩的映射细节：

- **BIGINT 返回字符串**：`id` 声明 `type: 'bigint'` 后拿到的是 `'1'` 这样的字符串，按 id 传参类型写 `string`——工程里满地的 `String(id)` 就是这个原因
- **DECIMAL 返回字符串**：金额计算先 `Number()` 转换，写入前 `toFixed(2)`——TypeORM 故意保留字符串避免浮点精度问题
- **@VersionColumn**：映射 `version` 乐观锁列，带版本的 save 更新会自动 +1
- **@CreateDateColumn**：映射 `created_at`，插入时自动填当前时间

验证（返回体逐字段对上表——`id`/`balance` 是字符串、`createdAt` 是 ISO 时间、可空字段允许 null）：

```bash
curl http://127.0.0.1:3000/users/2
# → 200 {"id":"2","email":"lisi@example.com","username":"李四","phone":"13912345678","age":25,
#        "status":1,"balance":"500.00","version":1,"createdAt":"2024-01-01T01:00:00.000Z"}
```

关系装饰器的实际用例——Order 同时有 N:1 和 1:N：

> 摘自 `./code/MySQL 操作/src/entity/Order.ts`

```ts
import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn } from 'typeorm'
import { User } from './User'
import { OrderItem } from './OrderItem'

@Entity('orders', { comment: '订单表' })
export class Order {
    @PrimaryGeneratedColumn({ type: 'bigint' })
    id!: string

    /** 下单用户（逻辑关联，schema 未声明物理外键） */
    @Column({ name: 'user_id', type: 'bigint' })
    userId!: string

    @Column({ type: 'decimal', precision: 10, scale: 2, default: 0.0 })
    amount!: string

    @Column({ type: 'tinyint', default: 1 })
    status!: number

    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date

    /** N:1 —— 多的一方存对方主键，JoinColumn 指向 user_id 列 */
    @ManyToOne(() => User, user => user.orders)
    @JoinColumn({ name: 'user_id' })
    user?: User

    /** 1:N 反向关系，不落库，只做关联加载 */
    @OneToMany(() => OrderItem, item => item.order)
    items?: OrderItem[]
}
```

关系小结：

- **@ManyToOne（N:1）**：多的一方存对方主键列。`Order.user` 对应 `orders.user_id`，`@JoinColumn({ name: 'user_id' })` 指定外键列；第二个参数 `user => user.orders` 是反向声明，让两边关系互相知道
- **@OneToMany（1:N）**：反向关系，**不落库**，只做关联加载。`User.orders` 在表上没有对应列，`GET /users/:id/orders` 的预加载靠它
- **一对一 @OneToOne、多对多 @ManyToMany + @JoinTable**：本工程没用到——`order_items` 中间表被手工拆成两个 `@ManyToOne`（`OrderItem.order`、`OrderItem.product`），业务工程里这是更常见的做法，中间表自己还有 `quantity`、`price` 这类业务列

命名策略：TypeORM 默认按属性名映射列名，蛇形列名（`user_id`、`change_amount`、`created_at`）用 `@Column({ name: ... })` 显式指定；表名与表注释在 `@Entity('orders', { comment: '订单表' })` 里声明。别依赖大小写自动转换，显式 `name` 最稳。

## 生产常见用法

Repository 把 SQL 封装成方法调用，生产里最常用的四类操作：

- 查询：`find / findOneBy`，存在性判定 → 404
- 写入：`insert / update / delete`，字段白名单、唯一键 409
- 关联加载与 N+1：`relations` 预加载、`In` 批量
- 并发更新：乐观锁 version + CAS + 重试

### 查询

查询与存在性判定（404 语义在这里产生）：

> 摘自 `./code/MySQL 操作/src/service/user.service.ts`

```ts
import { dataSource as AppDataSource } from '../data-source'
import { User } from '../entity/User'
import { HttpError } from '../middleware/errorHandler'

/**
 * service 层：业务规则（存在性判定 → 404、字段白名单、decimal 转换）都在这里。
 * 路由/controller 只管状态码，SQL 细节被 repository 封装在这层之下。
 */
const repo = () => AppDataSource.getRepository(User)

export async function list(): Promise<User[]> {
    return repo().find({ order: { id: 'ASC' } })
}

export async function getById(id: number): Promise<User> {
    const user = await repo().findOneBy({ id: String(id) })
    if (!user) throw new HttpError(404, `用户不存在: id=${id}`)
    return user
}
```

`findOneBy` 查不到返回 null，`getById` 据此抛 `HttpError(404)`——存在性判定收在 service 层，controller 只管把错误转成状态码；`list` 返回数组，空列表同样 200。

验证：

```bash
curl http://127.0.0.1:3000/users
# → 200，返回 5 个用户（张三/李四/王五/赵六/钱七），按 id 升序

curl http://127.0.0.1:3000/users/1
# → 200，张三整行

curl http://127.0.0.1:3000/users/999
# → 404 {"message":"用户不存在: id=999"}
```

### 写入

写入三件套（create / update / remove）：

> 摘自 `./code/MySQL 操作/src/service/user.service.ts`

```ts
// insert：INSERT 后 identifiers 里带自增 id，再查回整行返回给前端
export async function create(input: CreateUserInput): Promise<User> {
    if (typeof input.username !== 'string' || !input.username.trim()) throw new HttpError(400, 'username 必填')
    if (typeof input.email !== 'string' || !input.email.includes('@')) throw new HttpError(400, 'email 必填且需合法')
    if (input.age !== undefined && input.age !== null && !Number.isInteger(Number(input.age))) {
        throw new HttpError(400, 'age 必须是整数')
    }
    const result = await repo().insert({
        username: input.username.trim(),
        email: input.email.trim(),
        phone: typeof input.phone === 'string' && input.phone ? input.phone : null,
        age: input.age === undefined || input.age === null ? null : Number(input.age),
        // decimal 列统一走字符串，避免 JS 浮点数写入产生精度尾巴
        balance: input.balance === undefined ? '0.00' : Number(input.balance).toFixed(2)
    })
    const id = String(result.identifiers[0].id)
    const created = await repo().findOneBy({ id })
    if (!created) throw new HttpError(500, `创建后查询失败: id=${id}`)
    return created
}

// PUT 只开放这些字段：email 是登录账号不允许随意改，version/created_at 由系统管
const UPDATE_FIELDS = ['username', 'phone', 'age', 'status', 'balance'] as const

export async function update(id: number, body: Record<string, unknown>): Promise<User> {
    await getById(id) // 先确认存在，404 语义在这里产生
    const patch: Record<string, unknown> = {}
    for (const field of UPDATE_FIELDS) {
        if (body[field] !== undefined) patch[field] = body[field]
    }
    if (Object.keys(patch).length === 0) throw new HttpError(400, '没有可更新字段')
    if (patch['balance'] !== undefined) patch['balance'] = Number(patch['balance']).toFixed(2)
    if (patch['age'] !== undefined && !Number.isInteger(Number(patch['age']))) {
        throw new HttpError(400, 'age 必须是整数')
    }
    await repo().update(id, patch)
    const updated = await repo().findOneBy({ id: String(id) })
    if (!updated) throw new HttpError(500, `更新后查询失败: id=${id}`)
    return updated
}

export async function remove(id: number): Promise<void> {
    const result = await repo().delete(id)
    if (!result.affected) throw new HttpError(404, `用户不存在: id=${id}`)
}
```

API 语义与返回值：

- **insert()** 只插入，返回 `InsertResult`：`identifiers` 数组里带数据库生成的自增 id（BIGINT 是字符串）——工程惯例是 insert 后再 `findOneBy` 查回整行返回给前端
- **update()** 是"不查直接改"，按条件（或 id）更新，返回 `UpdateResult.affected`
- **delete()** 按条件删，返回 `DeleteResult.affected`——affected 为空说明目标不存在，上面的 `remove()` 据此抛 404
- **save()** 在本工程没出场：它接管实体完整生命周期——没 id 就 INSERT、有 id 就 UPDATE（更新自动带上 @VersionColumn 的 version 条件并 +1）。`insert / update` 意图更明确；"查出来改属性再 save"适合读改写场景
- **字段白名单**：PUT 只开放 `UPDATE_FIELDS` 五个字段，email/version/created_at 由系统管——API 层防误改的第一道闸

409 重复键：email 的 `UNIQUE KEY uq_email` 由 MySQL 拦截（errno 1062），统一错误中间件 `errorHandler` 识别后转 409。格式/必填校验在 service 层抛 `HttpError(400)`，数据库层约束由 errorHandler 兜底。

验证（新增 → 重复 → 更新 → 删除，一条链走完写操作，删的是刚建的用户，不动演示数据；`id` 为数据库分配的自增值）：

```bash
curl -X POST http://127.0.0.1:3000/users -H "Content-Type: application/json" \
     -d '{"username":"测试用户","email":"test-user@example.com"}'
# → 201 {"id":"<自增id>","email":"test-user@example.com","username":"测试用户",
#        "phone":null,"age":null,"status":1,"balance":"0.00",...}

curl -X POST http://127.0.0.1:3000/users -H "Content-Type: application/json" \
     -d '{"username":"测试用户","email":"test-user@example.com"}'
# → 409 {"message":"唯一键冲突：email 已存在"}

curl -X PUT http://127.0.0.1:3000/users/<自增id> -H "Content-Type: application/json" -d '{"balance": 88.88}'
# → 200，返回整行，balance "88.88"（version 同步 +1）

curl -X DELETE http://127.0.0.1:3000/users/<自增id>
# → 204，无响应体（affected 为空才会 404）
```

### 关联加载与 N+1

1:N 关联用 `relations` 预加载——`relations: { orders: true }` 让 TypeORM 生成一条 LEFT JOIN，一次查询同时拿回用户和他的全部订单：

> 摘自 `./code/MySQL 操作/src/service/user.service.ts`（运行命令：`npm run dev` 后 `curl http://127.0.0.1:3000/users/1/orders`）

```ts
/**
 * OneToMany 预加载：relations 指定后 TypeORM 生成一条 LEFT JOIN，
 * 一次查询同时拿回用户和他的全部订单（对比循环逐个查询的 N+1 写法）。
 */
export async function getOrders(id: number) {
    const user = await repo().findOne({
        where: { id: String(id) },
        relations: { orders: true },
        order: { id: 'ASC', orders: { id: 'ASC' } }
    })
    if (!user) throw new HttpError(404, `用户不存在: id=${id}`)
    return { userId: user.id, username: user.username, orders: user.orders ?? [] }
}
```

验证（一次 JOIN 拿回用户与全部订单）：

```bash
curl http://127.0.0.1:3000/users/1/orders
# → 200 {"userId":"1","username":"张三","orders":[...5 笔订单...]}
```

**N+1 现象**：`GET /orders` 不带参数时返回 12 行订单，每行只有 `userId`。如果调用方在循环里逐个 `findOneBy({ id: o.userId })` 补用户名，就是 1 + 12 次往返——列表 1 次、每行关联 1 次，这正是 N+1。

两种解法，工程里都有：

**解法一：一条 LEFT JOIN 预加载**（`?withUser=1`）。controller 把查询串解析成布尔值传入，service 按需切换：

> 摘自 `./code/MySQL 操作/src/service/order.service.ts`

```ts
export async function list(withUser: boolean) {
    // withUser=false：只查订单列；withUser=true：LEFT JOIN 一次查回 user，N+1 的解法之一
    return withUser
        ? orderRepo().find({ relations: { user: true }, order: { id: 'ASC' } })
        : orderRepo().find({ order: { id: 'ASC' } })
}
```

`relations: { user: true }` 预加载的是 N:1 关联，12 行订单一条 SQL 带出 username：

```bash
curl "http://127.0.0.1:3000/orders?withUser=1"
# → 200，12 行订单，每行带 user 对象（一条 LEFT JOIN 替代 1+12 次往返）
```

**解法二：批量 IN**。把关联 id 收集后 `repo.find({ where: { id: In(ids) } })` 一次查回（`In` 从 typeorm 导入），适合两步处理后还要做内存组装的场景。

选择标准：**优先 `relations` 预加载（一条 JOIN）；确实要分两步时用 `In` 批量；循环里逐条查永远不对**。

### 并发更新（乐观锁 CAS）

并发改同一行，业务工程里更常用乐观锁——普通 UPDATE 加版本条件：

> 摘自 `./code/MySQL 操作/src/service/product.service.ts`（运行命令：`npm run dev` 后 `PUT /products/1/stock`）

```ts
/**
 * 乐观锁扣库存（CAS：Compare-And-Swap）：
 *   1. 读快照：SELECT stock, version
 *   2. 带版本写：UPDATE ... SET stock = stock + delta, version = version + 1
 *              WHERE id = ? AND version = 快照里的 version
 *   3. affected = 0 → 说明读快照之后有其他请求先把 version 改掉了 → 拿新快照重试（最多 3 次）
 * 与悲观锁（SELECT ... FOR UPDATE 长期锁行）相比，乐观锁不加锁，
 * 适合冲突少、读多的场景；重试耗尽说明并发极高，返回 409 让客户端稍后再试。
 */
export async function updateStock(id: number, delta: number) {
    const repo = AppDataSource.getRepository(Product)

    for (let attempt = 1; attempt <= MAX_RETRY; attempt++) {
        // 1. 读快照
        const product = await repo.findOne({
            where: { id: String(id) },
            select: { id: true, stock: true, version: true }
        })
        if (!product) throw new HttpError(404, `商品不存在: id=${id}`)

        // 库存扣成负数是业务错，直接 400，不参与重试
        const newStock = product.stock + delta
        if (newStock < 0) {
            throw new HttpError(400, `库存不足：当前 ${product.stock}，扣 ${-delta} 会变成负数`)
        }

        // 2. 带版本写（delta 已在 controller 校验为整数，可安全拼进表达式）
        const result = await repo
            .createQueryBuilder()
            .update(Product)
            .set({ stock: () => `stock + (${delta})`, version: () => 'version + 1' })
            .where('id = :id AND version = :version', { id, version: product.version })
            .execute()

        // 3. affected > 0 说明 CAS 成功；= 0 说明 version 已被别人改掉，循环拿新快照重试
        if (result.affected && result.affected > 0) {
            return { id, stock: newStock, version: product.version + 1, attempts: attempt }
        }
    }
    throw new HttpError(409, `并发冲突：乐观锁重试 ${MAX_RETRY} 次仍失败，请稍后重试`)
}
```

两个实现细节：`set()` 里的函数值（`() => 'stock + (5)'`）让 TypeORM 生成表达式而不是字面量；@VersionColumn 的自动维护只在 `save()` 里生效，**显式的条件更新才是防并发覆盖的关键**。

验证（第二条把库存复原，第三条验证扣负保护）：

```bash
curl -X PUT http://127.0.0.1:3000/products/1/stock -H "Content-Type: application/json" -d '{"delta": 5}'
# → 200 {"id":1,"stock":105,"version":2,"attempts":1}——一次 CAS 命中，version 1 → 2

curl -X PUT http://127.0.0.1:3000/products/1/stock -H "Content-Type: application/json" -d '{"delta": -5}'
# → 200 {"stock":100,"version":3,"attempts":1}——复原刚才的改动

curl -X PUT http://127.0.0.1:3000/products/1/stock -H "Content-Type: application/json" -d '{"delta": -1000}'
# → 400 {"message":"库存不足：当前 100，扣 1000 会变成负数"}
```

## 复杂查询：QueryBuilder

条件对象表达不了的场景（动态筛选、聚合、子查询）用 QueryBuilder——"SQL 视角写 ORM"：链式方法与 SQL 子句一一对应（`where / innerJoin / groupBy / orderBy / take / skip`），但参数依旧走绑定，防注入不变。

工程示例——按用户聚合的下单报表：

> 摘自 `./code/MySQL 操作/src/service/order.service.ts`（运行命令：`npm run dev` 后 `curl http://127.0.0.1:3000/orders/report`）

```ts
/**
 * 报表：INNER JOIN users 带出用户名，按 user 分组 COUNT/SUM，只统计 status=1 的有效订单。
 * 教学点：聚合结果不是实体行，用 getRawMany() 拿原始行（字段名就是 select 的别名）。
 */
export async function report() {
    return orderRepo()
        .createQueryBuilder('o')
        .select('u.username', 'username')
        .addSelect('o.user_id', 'userId')
        .addSelect('COUNT(o.id)', 'orderCount')
        .addSelect('SUM(o.amount)', 'totalAmount')
        .innerJoin(User, 'u', 'u.id = o.user_id')
        .where('o.status = :status', { status: 1 })
        .groupBy('o.user_id')
        .orderBy('totalAmount', 'DESC')
        .getRawMany()
}
```

四个要点：

- `innerJoin(User, 'u', 'u.id = o.user_id')`：JOIN 用户表带出用户名。用实体类做 JOIN 目标、ON 条件显式给出；关系路径写法 `innerJoin('o.user', 'u')` 也行，TypeORM 会自动拼 ON
- `:status` 占位符 + `{ status: 1 }`：参数化绑定，防注入不因换 ORM 而失效
- `groupBy('o.user_id')` + `orderBy('totalAmount', 'DESC')`：分组聚合、按总额降序
- `getRawMany()`：聚合结果不是实体行，拿原始对象——字段名就是 `select` 的别名

验证（基础数据口径；聚合结果全是字符串——`getRawMany()` 拿的是原始行）：

```bash
curl http://127.0.0.1:3000/orders/report
# → 200，按 totalAmount 降序：
# [{"username":"王五","userId":"3","orderCount":"3","totalAmount":"1929.00"},
#  {"username":"李四","userId":"2","orderCount":"4","totalAmount":"1708.90"},
#  {"username":"张三","userId":"1","orderCount":"5","totalAmount":"1647.40"}]
```

跑过下方「事务」章的成功下单后，张三会多一笔 100 元订单（6 笔、1747.40 升至第一）。

## 事务

事务边界放在 service 层：`dataSource.transaction` 把多步写入包进一个数据库事务，**回调里抛出任何错误（包括业务错）→ TypeORM 自动 ROLLBACK**：

> 摘自 `./code/MySQL 操作/src/service/order.service.ts`（运行命令：`npm run dev` 后 `POST /orders`）

```ts
/**
 * 下单事务：dataSource.transaction 把 5 步包在一个数据库事务里，
 * 回调中抛出任何错误（包括下面的业务错）→ TypeORM 自动 ROLLBACK。
 * ① 查用户余额 → ② 余额不足抛业务错（触发回滚）→ ③ 扣 balance → ④ 插 order → ⑤ 插 balance_log
 * 保证"扣了钱却没有订单/流水"这类脏状态永远不会落库。
 */
export async function createOrderWithTransaction(userId: number, amount: number) {
    return AppDataSource.transaction(async em => {
        // ① 查用户余额
        const user = await em.getRepository(User).findOneBy({ id: String(userId) })
        if (!user) throw new HttpError(404, `用户不存在: id=${userId}`)
        const balance = Number(user.balance)

        // ② 余额不足：从事务回调里抛业务错，TypeORM 捕获后自动 ROLLBACK
        if (balance < amount) {
            throw new HttpError(400, `余额不足：当前余额 ${balance.toFixed(2)}，本次需扣 ${amount.toFixed(2)}`)
        }

        const remaining = (balance - amount).toFixed(2)

        // ③ 扣余额
        await em.update(User, { id: String(userId) }, { balance: remaining })

        // ④ 插订单
        const orderResult = await em.insert(Order, {
            userId: String(userId),
            amount: amount.toFixed(2),
            status: 1
        })
        const orderId = String(orderResult.identifiers[0].id)

        // ⑤ 插余额流水（type=pay，change_amount 记负数表示支出）
        const logResult = await em.insert(BalanceLog, {
            userId: String(userId),
            changeAmount: (-amount).toFixed(2),
            type: 'pay'
        })

        return { orderId, remainingBalance: remaining, balanceLogId: String(logResult.identifiers[0].id) }
    })
}
```

关键规则：**回调里所有操作必须用 `em`（事务作用域的 EntityManager）**——它和事务共享同一个连接；在回调里用外层 `dataSource` 的 Repository 会脱离事务。中途任何一步抛错，所有写入一起回滚。

验证（成功与失败各一条，`orderId`/`balanceLogId` 为自增值）：

```bash
curl -X POST http://127.0.0.1:3000/orders -H "Content-Type: application/json" \
     -d '{"userId": 1, "amount": 100}'
# → 201 {"orderId":"<新订单id>","remainingBalance":"900.00","balanceLogId":"<流水id>"}

curl -X POST http://127.0.0.1:3000/orders -H "Content-Type: application/json" \
     -d '{"userId": 5, "amount": 10}'
# → 400 {"message":"余额不足：当前余额 0.00，本次需扣 10.00"}
```

成功例会改变库状态（张三余额 900、订单+1、流水+1），验证后用 SQL 复原：

```sql
DELETE FROM orders WHERE id > 12;
UPDATE users SET balance = 1000.00 WHERE id = 1;
DELETE FROM balance_log WHERE type = 'pay';
```

## 迁移

`synchronize: false` 之后，表结构变更的正规军是迁移——**每个变更是一个带时间戳的类，up() 应用、down() 回滚**。执行机制：

- 按文件名里的时间戳排序执行，记录到 `migrations` 表
- 已执行过的迁移重复跑自动跳过
- `migration:revert` 回滚最近一次：执行 down() 并删掉对应记录

CLI 配置都在 data-source.ts 里（上文摘录可见：glob 注册迁移文件、`-d src/data-source.ts` 指定配置源）。npm scripts：

> 摘自 `./code/MySQL 操作/package.json`

```json
  "scripts": {
    "dev": "ts-node-dev --respawn src/server.ts",
    "build": "tsc",
    "migration:generate": "typeorm-ts-node-commonjs migration:generate -d src/data-source.ts",
    "migration:run": "typeorm-ts-node-commonjs migration:run -d src/data-source.ts",
    "migration:revert": "typeorm-ts-node-commonjs migration:revert -d src/data-source.ts"
  },
```

全流程（实测通过）——generate 需要位置参数给迁移文件路径：

```bash
npm run migration:generate -- src/migration/CreateDemoNotes   # 对比实体与库结构 → 生成 src/migration/1796053316145-CreateDemoNotes.ts
npm run migration:run                                         # 执行未跑的迁移 → demo_notes 表建好
npm run migration:revert                                      # 回滚最近一次迁移 → demo_notes 表删除
```

generate 会对比**全部注册实体**与库结构：业务五表是既有表（以库为准，实体未声明 unsigned、索引等差异会被一并列出），**原始产物直接执行会破坏既有库**——DROP 业务表的全部索引（uq_email、idx_user_created 等）、改列定义（UNSIGNED、datetime 精度）、给四张表加物理外键。数据行不会丢，但演示环境就废了。**产物必须人工审查**：工程里的这份迁移已裁剪为只保留 demo_notes 建表语句，照此裁剪后再 run：

> 摘自 `./code/MySQL 操作/src/migration/1796053316145-CreateDemoNotes.ts`

```ts
import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * migration:generate 生成的迁移（已人工审查裁剪）：
 * generate 对比「全部注册实体」与「库结构」，业务五表是既有表（以库为准，
 * 实体未声明 unsigned/索引等差异会被一并列出），本迁移只保留新表 demo_notes
 * 的建表部分，其余对业务表的改写已手工删除——generate 的产物永远要先审查再执行。
 */
export class CreateDemoNotes1796053316145 implements MigrationInterface {
    name = 'CreateDemoNotes1796053316145'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE \`demo_notes\` (\`id\` int UNSIGNED NOT NULL AUTO_INCREMENT, \`title\` varchar(128) NOT NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), PRIMARY KEY (\`id\`)) ENGINE=InnoDB COMMENT="迁移演示表"`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE \`demo_notes\``);
    }

}
```

migration:run 实测输出（关键行）——事务里建表、往 migrations 表记一行：

```text
query: CREATE TABLE `demo_notes` (`id` int UNSIGNED NOT NULL AUTO_INCREMENT, `title` varchar(128) NOT NULL, `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), PRIMARY KEY (`id`)) ENGINE=InnoDB COMMENT="迁移演示表"
query: INSERT INTO `mysql_demo`.`migrations`(`timestamp`, `name`) VALUES (?, ?) -- PARAMETERS: [1796053316145,"CreateDemoNotes1796053316145"]
Migration CreateDemoNotes1796053316145 has been executed successfully.
```

migration:revert 实测输出（关键行）——删表、删对应记录：

```text
query: DROP TABLE `demo_notes`
query: DELETE FROM `mysql_demo`.`migrations` WHERE `timestamp` = ? AND `name` = ? -- PARAMETERS: [1796053316145,"CreateDemoNotes1796053316145"]
Migration CreateDemoNotes1796053316145 has been reverted successfully.
```
