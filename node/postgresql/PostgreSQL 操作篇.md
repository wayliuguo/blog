# PostgreSQL 操作篇

> 配套工程 `code/pg-demo`（TypeORM 0.3 + pg），表结构与种子数据来自《PostgreSQL 进阶》的 `code/sql/00-schema.sql`（五表：users / products / orders / employees / jobs），实体只做映射，`synchronize: false`。全部脚本已实跑验证。

## 环境准备

服务与数据初始化见《PostgreSQL 进阶》篇首「环境准备」（起 PG 服务 → 导入 `00-schema.sql`）。工程侧只要三步：

```bash
cd code/pg-demo
cp .env.example .env    # PG_HOST / PG_PORT / PG_USER / PG_PASSWORD / PG_DB
npm install
npm run bootstrap       # 建库 pg_demo + 导入 00-schema.sql（幂等，可重复跑）
```

本机精简版 PG 没有 psql 也没关系，`bootstrap` 用 pg 驱动代劳建库与造数——这也是"驱动能干 psql 大部分活"的一次实测。

---

## ① 原生驱动速览：pg

TypeORM 底层就是 pg。原生层日常只记四件事：连接池、参数化（`$1/$2`）、事务（借 client）、`RETURNING`。

```js
// 示意片段（完整工程化见 pg-demo）
import pg from 'pg'
const pool = new pg.Pool({ connectionString: 'postgres://postgres:postgres@127.0.0.1:5432/pg_demo' })

// ① 参数化：占位符是 $1/$2（与 MySQL 的 ? 不同）
const { rows } = await pool.query('SELECT id, name FROM products WHERE category = $1 LIMIT 10', ['外设'])

// ② RETURNING：写操作直接拿回结果行（MySQL 要再 SELECT 一次，PG 一步到位）
const { rows: [updated] } = await pool.query(
    'UPDATE products SET stock = stock - 1 WHERE id = $1 AND stock >= 1 RETURNING stock', [2])
if (!updated) throw new Error('售罄')

// ③ 事务：从池里借一个 client，BEGIN/COMMIT 都发在同一个 client 上，用完必须 release
const client = await pool.connect()
try {
    await client.query('BEGIN')
    // ...多条语句...
    await client.query('COMMIT')
} catch (e) {
    await client.query('ROLLBACK')
    throw e
} finally {
    client.release()
}
```

工程化时这些都要被 DataSource / QueryRunner 包起来，下面逐个看。

---

## ② 连接管理：DataSource

> 摘自 `src/data-source.ts` + `src/01-connect.ts`（运行：`npm run connect`）

```ts
export const AppDataSource = new DataSource({
    type: 'postgres',
    host: process.env.PG_HOST,          // 连接参数全部走 .env，代码里不出现明文连接信息
    port: Number(process.env.PG_PORT),
    username: process.env.PG_USER,
    password: process.env.PG_PASSWORD,
    database: process.env.PG_DB,
    poolSize: 10,
    synchronize: false,                 // 表结构由 00-schema.sql / 迁移管理，不让 ORM 改表
    entities: [User, Product, Order, Employee, Job],
})
```

实测输出：

```txt
=== 1. 初始化 DataSource ===
  initialized = true （重复 initialize 会抛 AlreadyInitialized）
=== 2. 环境自检 ===
  version = PostgreSQL 16.4,  database = pg_demo
=== 3. 连接池 ===
  products 行数 = 10 （驱动返回 int4 就是 number；numeric/bigint 才是 string，见 02 篇）
=== 4. destroy ===
  initialized = false （再发查询会抛 EntityMetadataNotFound / NotConnected）
```

三个要点：

| 要点 | 说明 |
|------|------|
| `initialize()` 幂等性差 | 重复调用直接抛错；应用里全局只建一个 DataSource（单例），测试里 `destroy()` 后才能重建 |
| `synchronize: false` | 生产纪律与 MySQL 侧一致：表结构变更进迁移文件（见 ⑦） |
| 池子归 DataSource 管 | 不需要手动 `connect()`/`release()`，ORM 层帮你借还；`destroy()` 才会真正关池 |

---

## ③ 实体映射：PG 类型与 JS 类型的对应

> 摘自 `src/entity/Product.ts`（运行：`npm run entity`）

```ts
@Entity('products')
export class Product {
    @PrimaryGeneratedColumn()
    id!: number                              // SERIAL → 自增主键

    // PG 的 NUMERIC：TypeORM 返回的是「字符串」而不是 number，避免浮点精度丢失
    @Column({ name: 'price', type: 'numeric', precision: 10, scale: 2 })
    price!: string

    // PG 的 TEXT[]：array: true 映射数组类型
    @Column({ name: 'tags', type: 'text', array: true, default: () => "'{}'" })
    tags!: string[]

    @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
    createdAt!: Date
}

@Entity('jobs')
export class Job {
    // JSONB：半结构化类型，直接映射对象
    @Column({ name: 'payload', type: 'jsonb' })
    payload!: Record<string, unknown>
}
```

**最容易踩的坑：NUMERIC 返回 string**。实测：

```txt
=== 2. numeric 是字符串 ===
  price 类型 = string  值 = 29.90 （PG NUMERIC → string，防浮点误差；要算术就 Number() 或 SQL 里算）
  tags = [ '快充', '编织' ] （TEXT[] 直接是 string[]，array: true 的映射）
```

为什么是 string：JS 的 `number` 是 IEEE 754 双精度，`0.1 + 0.2 !== 0.3`；PG 的 NUMERIC 是精确十进制，驱动不敢帮你强转，宁可给你字符串。纪律：

- 金额比较/汇总 → 在 SQL 里算（`SUM`、`ORDER BY` 都没问题）
- 拿回 JS 里展示 → 直接用字符串
- 拿回 JS 里算术 → `Number(p.price)` 自己负责精度

外键关系用「显式 `@Column` 存外键值 + 同名 `@JoinColumn`」的标准模式（与 MySQL 侧一致）：

```ts
@Column({ name: 'user_id', type: 'integer' })
userId!: number

@ManyToOne(() => User, (user) => user.orders)
@JoinColumn({ name: 'user_id' })
user!: User
```

---

## ④ CRUD：insert 回填、条件更新、ON CONFLICT

> 摘自 `src/02-entity-crud.ts`（运行：`npm run entity`）

**插入与自增主键回填**：

```ts
const inserted = await repo.insert({ name: 'frank', email: 'frank@demo.com', level: 2 })
const newId = inserted.generatedMaps[0].id as number
```

```txt
=== 1. 插入与自增主键 ===
  insert 后 generatedMaps[0].id = 6 （SERIAL 主键回填）
```

**条件更新**——`update(条件, 值)` 的第一个参数就是 WHERE，永远带条件：

```ts
const upd = await prodRepo.update({ id: 1 }, { stock: 480 })
console.log(upd.affected)   // 1
```

**jsonb 整体覆盖写**：

```txt
=== 4. jsonb 读写 ===
  payload = {"to":"alice@demo.com","type":"send_email"} （jsonb → 对象，驱动自动解析）
  改 payload 后 affected = 1 （jsonb 整体覆盖写，要增量得用 jsonb_set SQL）
```

**UPSERT（ON CONFLICT）**——TypeORM 的 `orUpdate` 会生成 `ON CONFLICT ... DO UPDATE`。注意冲突列必须有唯一约束（email 是 UNIQUE 的，name 不是）：

```ts
await repo.createQueryBuilder()
    .insert().into(User)
    .values({ name: 'grace', email: 'grace@demo.com', level: 1 })
    .orUpdate(['level'], ['email'])
    .execute()
// 同 email 再插一次：变成更新而不是唯一约束报错
const dup = await repo.createQueryBuilder()
    .insert().into(User)
    .values({ name: 'grace', email: 'grace@demo.com', level: 3 })
    .orUpdate(['level'], ['email'])
    .returning(['id', 'level'])
    .execute()
```

```txt
=== 5. 删除与 upsert ===
  delete({ id }) → affected = 1
  orUpdate（ON CONFLICT (email)）第二次写入 → raw = [{"id":7,"level":3}] （同 email 再插，变成更新而不是唯一约束报错）
```

**RETURNING 的返回结构**：TypeORM 的 `query()` 对写操作返回 `[rows, rowCount]`，行在第一项里——直接 `ret[0].id` 是 undefined，这是实测踩过的坑：

```ts
const ret = await ds.query(
    `UPDATE jobs SET status = 'running', locked_by = 'worker-1'
     WHERE id = (SELECT id FROM jobs WHERE status = 'pending' ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED)
     RETURNING id, payload`,
)
const claimed = ret[0]   // ← 行数组在这里
```

```txt
=== 4. RETURNING：写操作直接拿回行 ===
  抢到任务 1，payload = {"to":"alice@demo.com","type":"send_email","retried":true}（SKIP LOCKED 任务队列见进阶篇）
```

---

## ⑤ 关联与 N+1

> 摘自 `src/03-relations.ts`（运行：`npm run relation`）

```ts
// 全量关联：TypeORM 会先查主表，再把外键集合起来查关联表（两条 SQL，不是逐行查）
const users = await repo.find({
    relations: { orders: true },
    select: { id: true, name: true, orders: { id: true, amount: true, status: true } },
})
```

```txt
=== 1. relations 全量关联 ===
  alice：3 张订单，金额 = [199.00, 399.00, 269.00]
  bob：3 张订单，金额 = [399.00, 259.00, 269.00]
  carol：3 张订单，金额 = [899.00, 399.00, 329.00]
  关联里 amount 的类型 = string        ← NUMERIC→string 在关联对象里同样生效
```

统计类需求不要拉全量行，聚合下推给数据库：

```ts
const stats = await repo.createQueryBuilder('u')
    .leftJoin('u.orders', 'o')
    .select(['u.name AS name', 'COUNT(o.id)::int AS cnt', 'COALESCE(SUM(o.amount), 0) AS total'])
    .groupBy('u.id')
    .orderBy('total', 'DESC')
    .getRawMany()
```

```txt
=== 3. 关联统计（不拉全量行）===
  carol：3 张订单，累计 1627.00
  dave：3 张订单，累计 1146.00
  bob：3 张订单，累计 927.00
```

N+1 的产生与解法与 MySQL 侧完全一致：循环里逐条查关联就是 N+1，要么 `relations` 一次拿，要么 join。真正的 N+1 出现在「循环体里发查询」——把它当成 code review 的红灯。

---

## ⑥ QueryBuilder 与下探：CTE、窗口函数

> 摘自 `src/04-querybuilder.ts`（运行：`npm run querybuilder`）

QueryBuilder 够用就别下探；够不上的 PG 特色 SQL（递归 CTE、窗口函数、`FILTER`），用 `ds.query()` 原样发——这叫下探：

```ts
// 递归 CTE：TypeORM QueryBuilder 没有 WITH 语法，直接用 query()，这叫"下探"
const tree = await ds.query(`
    WITH RECURSIVE org AS (
        SELECT id, name, manager_id, 1 AS depth FROM employees WHERE manager_id IS NULL
        UNION ALL
        SELECT e.id, e.name, e.manager_id, org.depth + 1 FROM employees e JOIN org ON e.manager_id = org.id
    )
    SELECT name, depth FROM org ORDER BY depth, id
`)
```

```txt
=== 2. TypeORM 写不了的 SQL，用 query 原样发 ===
  CEO（第 1 层）
    技术总监（第 2 层）
    产品总监（第 2 层）
      后端组（第 3 层）
      前端组（第 3 层）
      设计组（第 3 层）
      运营组（第 3 层）
=== 3. 窗口函数：组内排名 ===
  第 1 名 carol，累计 1627.00
  第 2 名 alice，累计 1266.00
  第 3 名 dave，累计 1146.00
```

判断标准（与 MySQL 侧一致）：**Repository 方法 → QueryBuilder → query() 原生 SQL**，三级递进，每下一级就多一分"字符串拼 SQL"的注入风险与"失去类型检查"的代价，所以下探的 SQL 也必须参数化（`$1`）。

---

## ⑦ 事务与锁：QueryRunner、防超卖、40001

> 摘自 `src/05-transaction.ts`（运行：`npm run transaction`）

**QueryRunner 事务**——借 runner、开事务、出错回滚、finally 必 release：

```ts
const runner = ds.createQueryRunner()
await runner.connect()
await runner.startTransaction()
try {
    await runner.query(`UPDATE products SET stock = stock - 1 WHERE id = 2 AND stock > 0`)
    await runner.query(`INSERT INTO orders (user_id, product_id, qty, amount) VALUES (1, 2, 1, 399.00)`)
    await runner.commitTransaction()
} catch (e) {
    await runner.rollbackTransaction()
    throw e
} finally {
    await runner.release()      // 不还 runner，池子被抽干
}
```

```txt
=== 1. QueryRunner 事务 ===
  stock 120 → 119，两条语句一起提交
```

**防超卖三级姿势**（对应进阶篇 `80-stock-guard.sql`）：

```txt
=== 2. 条件更新防超卖（压判断进 WHERE，最简姿势）===
  affected = 1 ，剩余 stock = 298
=== 3. FOR UPDATE 锁行再判断 ===
  锁行读到的 stock = 200 ，判断后再扣，事务内该行别人动不了
```

```ts
// 姿势一：条件更新（首选，不需要显式锁）
await ds.query(`UPDATE products SET stock = stock - 1 WHERE id = 3 AND stock >= 1 RETURNING stock`)
// 姿势二：FOR UPDATE 锁行再判断（逻辑复杂时用）
await r2.query(`SELECT stock FROM products WHERE id = 4 FOR UPDATE`)
```

**REPEATABLE READ 写冲突与 40001 重试**——PG 的 RR 档位遇到写冲突不排队、直接报 `40001`，应用层要显式重试整个事务：

```ts
for (let attempt = 1; attempt <= 3; attempt++) {
    const r3 = ds.createQueryRunner()
    await r3.connect()
    await r3.startTransaction('REPEATABLE READ')
    try {
        // ...读写...
        await r3.commitTransaction()
        break
    } catch (e) {
        await r3.rollbackTransaction()
        if (e.code === '40001') continue    // serialization failure → 重试
        throw e
    } finally {
        await r3.release()
    }
}
```

单会话自测不出冲突对手，双会话时序见进阶篇「隔离级别」小节；这个 catch 40001 重试的骨架照抄即可。

---

## ⑧ 迁移：migration 类、migrations 表、回滚

> 摘自 `src/06-migration.ts`（运行：`npm run migration`）

```ts
export class AddRemark1764300000000 implements MigrationInterface {   // 类名必须以时间戳结尾
    async up(runner: QueryRunner): Promise<void> {
        await runner.query(`ALTER TABLE products ADD COLUMN remark TEXT NOT NULL DEFAULT ''`)
    }
    async down(runner: QueryRunner): Promise<void> {
        await runner.query(`ALTER TABLE products DROP COLUMN remark`)
    }
}

ds.setOptions({ migrations: [AddRemark1764300000000] })
await ds.initialize()
const ran = await ds.runMigrations({ transaction: 'each' })   // CLI 环境 migration:run 的 API 等价
await ds.undoLastMigration()                                  // 回滚最近一个
```

```txt
=== 1. migrate:run ===
  执行前 remark 存在 = false
  本次执行的迁移 = [ 'AddRemark1764300000000' ]
  执行后：products.remark 存在 = true
=== 2. migrations 表 ===
   { id: 1, name: 'AddRemark1764300000000', timestamp: '1764300000000' } （跑过的迁移都会记档，这就是"可审计"的来源）
=== 3. 回滚：undoLastMigration ===
  回滚后：products.remark 存在 = false
  重新 run 后：products.remark 存在 = true
```

纪律（与 MySQL 侧共用一套心智）：

- **类名必须带时间戳后缀**，否则 TypeORM 直接拒绝执行（`Migration class name should have a JavaScript timestamp appended`）
- up/down 永远成对写，保证可回滚
- 迁移文件进 git，部署流水线里跑 `migration:run`，禁止生产开 `synchronize`
- migrate:run 每个迁移单独一个事务（`transaction: 'each'`），一个失败不影响已跑过的

---

## ⑨ 生产实践清单

| 实践 | 理由 | 出处 |
|------|------|------|
| NUMERIC 一律当 string | 驱动不替你丢精度，算术自己 `Number()` 或下推 SQL | ③ |
| 写操作带条件且看 `affected` | 条件漏了就是全表更新/删除 | ④ |
| 金额幂等写用 ON CONFLICT | 重试、重复消息都不产生脏数据 | ④ |
| `query()` 写操作的返回是 `[rows, rowCount]` | 直接取第一层拿不到 RETURNING 行 | ④ |
| 统计聚合下推 SQL，别拉全量行 | 减少传输与内存，也让 PG 用上聚合优化 | ⑤ |
| Repository → QueryBuilder → query() 三级递进 | 够用就别下探，下探必须参数化 | ⑥ |
| 40001 重试骨架常备 | RR/SERIALIZABLE 的写冲突是设计行为，不是事故 | ⑦ |
| `synchronize: false` + 迁移 | 表变更可审计、可回滚 | ⑧ |
| SKIP LOCKED 任务队列 | 不引入 MQ 也能做异步，进阶篇 20 节可实跑 | ⑥ |

**下一步**：NestJS 里这一切的集成姿势（Module 组织、`forRootAsync`、事务的注入式用法）见《NestJS 入门 · 数据库与缓存集成》；进阶篇的隔离级别、SKIP LOCKED 队列、分区表、全文检索可直接在同一个库上实跑。
