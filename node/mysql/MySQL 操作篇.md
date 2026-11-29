# MySQL 操作篇

> 三段式的第三段：《MySQL 基础》讲概念，《MySQL 进阶》讲原理并造好了演示数据，本篇讲**在 Node 里怎么用**。所有代码逐字来自配套工程 `node/mysql/code/orm-demo`（TypeORM 全解）与 `code/MySQL 基础`（mysql2 原生），先按《MySQL 进阶》篇首「环境准备」造好 `mysql_demo` 库（10 万用户 / 1000 商品 / 1 万订单 / 2 万明细）再跑。

## 两种用法总览：原生驱动 vs ORM

| 维度 | mysql2 原生 | TypeORM |
|------|------------|---------|
| 写法 | 手写 SQL 字符串 | 实体类 + Repository API |
| 适合 | 简单脚本、复杂 SQL 调优、报表 | 业务工程（模型多、关系复杂） |
| 学习成本 | 低（会 SQL 就会用） | 中（要理解装饰器、关系映射） |
| 所在工程 | `code/MySQL 基础` | `code/orm-demo` |

一句话选型：**业务工程用 ORM，性能敏感的复杂查询仍允许下探到原生 SQL**（TypeORM 里可以用 `query()` 直接执行）。

## mysql2 原生速览

连接池 + 参数化 + 事务是原生驱动的三件套：

> 摘自 `code/MySQL 基础/src/db.js`

```js
// db.js：统一的数据访问入口
// 用 mysql2/promise 建立连接池（连接复用，避免每次请求都建连）
// 配置从 .env 读取，因此必须先加载 dotenv 再连接
require('dotenv').config()
const mysql = require('mysql2/promise')

// 从环境变量取配置，给默认值方便本地起服务
const pool = mysql.createPool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'mysql_demo',
    charset: 'utf8mb4', // 与库表一致，防止中文/emoji 乱码
    waitForConnections: true, // 连接不够时排队，而不是直接报错
    connectionLimit: 10,
    queueLimit: 0
})

// 便捷函数：只返回行，省得每个调用处都写 const [rows] = await pool.query(...)
async function query(sql, params) {
    const [rows] = await pool.query(sql, params)
    return rows
}

module.exports = { pool, query }
```

三个要点（详细原理见《MySQL 进阶》）：

1. **连接池**：`createPool` 建立可复用的连接集合，`waitForConnections: true` 让并发请求排队而不是报错
2. **参数化查询**：值一律用 `?` 占位符交给驱动转义，杜绝 SQL 注入；`INSERT INTO users (email, ...) VALUES (?, ?)` 而不是字符串拼接
3. **事务**：`pool.getConnection()` → `beginTransaction()` → `commit()` / `rollback()`，见进阶篇库存扣减与 `src/transaction.js`

## TypeORM 起步：连接与 DataSource

```bash
npm install typeorm mysql2 reflect-metadata dotenv
npm install -D typescript ts-node @types/node
```

TypeORM 依赖装饰器元数据，`tsconfig.json` 必须开两项：

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "commonjs",
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "strict": true
  }
}
```

**DataSource = 连接池 + 实体注册表 + 迁移配置**，一个应用通常只有一个实例：

> 摘自 `code/orm-demo/src/data-source.ts`

```ts
import 'reflect-metadata';
import * as dotenv from 'dotenv';
import { DataSource } from 'typeorm';
import { User } from './entity/User';
import { Product } from './entity/Product';
import { Order } from './entity/Order';
import { OrderItem } from './entity/OrderItem';
import { BalanceLog } from './entity/BalanceLog';

dotenv.config();

/**
 * DataSource = 连接池 + 实体注册表 + 迁移配置，一个应用通常只有一个实例。
 * 连接参数走 .env（与《MySQL 基础》的 mysql2 脚本同一套账号）。
 */
export const AppDataSource = new DataSource({
  type: 'mysql',
  host: process.env.DB_HOST ?? '127.0.0.1',
  port: Number(process.env.DB_PORT ?? 3306),
  username: process.env.DB_USER ?? 'root',
  password: process.env.DB_PASSWORD ?? 'root',
  database: process.env.DB_NAME ?? 'mysql_demo',
  // 连接池参数（mysql2 池直通）：按机器与业务压力调，不是越大越好
  poolSize: 10,
  entities: [User, Product, Order, OrderItem, BalanceLog],
  // synchronize 只适合本地调试：每次启动对比实体与表结构自动改表，生产必须关掉，改用迁移
  synchronize: false,
  logging: ['error', 'schema'],
  charset: 'utf8mb4_unicode_ci',
});

/** 各演示脚本共用的初始化入口 */
export async function bootstrap(): Promise<DataSource> {
  if (!AppDataSource.isInitialized) {
    await AppDataSource.initialize();
  }
  return AppDataSource;
}
```

`initialize()` 就是建立连接池的过程。跑一条最朴素的 SQL 验证连通性：

> 摘自 `code/orm-demo/src/01-connect.ts`（运行：`npm run connect`）

```ts
import { bootstrap } from './data-source';

/** 连接与连通性检查：DataSource.initialize() 就是建立连接池的过程 */
async function main() {
  const ds = await bootstrap();
  console.log('已连接:', ds.isInitialized);

  // 最朴素的一条 SQL：不经过实体，直接执行
  const rows: Array<{ one: number }> = await ds.query('SELECT 1 AS one');
  console.log('SELECT 1 =>', rows[0]);

  // 确认演示库就绪（数据来自《MySQL 进阶》篇首环境准备）
  const [{ total }] = await ds.query('SELECT COUNT(*) AS total FROM users');
  console.log('users 行数 =>', total);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error('连接失败:', e.message);
    process.exit(1);
  });
```

实测输出：`users 行数 => 100000`。

## 实体与列映射

实体类 ↔ 表，属性 ↔ 列。蛇形列名用 `name` 显式映射，**别依赖大小写自动转换**：

> 摘自 `code/orm-demo/src/entity/Order.ts`

```ts
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from './User';
import { OrderItem } from './OrderItem';

@Entity('orders', { comment: '订单表' })
export class Order {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  /** 下单用户（逻辑关联，schema 未声明物理外键） */
  @Column({ name: 'user_id', type: 'bigint' })
  userId!: string;

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0.00 })
  amount!: string;

  @Column({ type: 'tinyint', default: 1 })
  status!: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  /** N:1 —— 多的一方存对方主键，JoinColumn 指向 user_id 列 */
  @ManyToOne(() => User)
  @JoinColumn({ name: 'user_id' })
  user?: User;

  /** 1:N 反向关系，不落库，只做关联加载 */
  @OneToMany(() => OrderItem, (item) => item.order)
  items?: OrderItem[];
}
```

四个容易踩的映射细节：

- **BIGINT 返回字符串**：`id` 声明 `type: 'bigint'` 后拿到的 id 是 `'131071'` 这样的字符串，按 id 传参时类型写 `string`
- **DECIMAL 返回字符串**：金额计算先 `Number()` 转换——TypeORM 故意保留字符串避免浮点精度问题
- **@VersionColumn**：映射表里的 `version` 乐观锁列，`save()` 更新时会自动 +1（见 02-crud 的实测输出）
- **@CreateDateColumn**：映射 `created_at`，插入时自动填当前时间

## CRUD：Repository API

> 摘自 `code/orm-demo/src/02-crud.ts`（运行：`npm run crud`）

```ts
import { bootstrap } from './data-source';
import { User } from './entity/User';

/** Repository CRUD：增删改查的最惯用 API */
async function main() {
  const ds = await bootstrap();
  const repo = ds.getRepository(User);

  // ---------- CREATE：insert 只插入，返回生成结果 ----------
  const email = `orm-demo-${Date.now()}@example.com`;
  const result = await repo.insert({
    email,
    username: 'ORM演示用户',
    status: 1,
  });
  console.log('insert 受影响行数:', result.identifiers.length, '生成 id:', result.identifiers[0]);

  // ---------- READ：findOneBy 等值查询 ----------
  const found = await repo.findOneBy({ email });
  console.log('查到用户:', found?.id, found?.username, '余额', found?.balance);

  // ---------- UPDATE：先查出来改属性，再 save（走乐观锁 version 比对） ----------
  found!.balance = '88.88';
  const saved = await repo.save(found!);
  console.log('save 后余额:', saved.balance, '版本号:', saved.version); // version 1 -> 2

  // update() 是"不查直接改"，适合已知 id 的场景；返回 affected
  const affected = await repo.update({ email }, { status: 2 });
  console.log('update 受影响行数:', affected.affected);

  // ---------- READ 列表：find + 条件对象 ----------
  const frozen = await repo.find({ where: { status: 2 }, take: 3, order: { id: 'DESC' } });
  console.log('冻结用户（前3）:', frozen.map((u) => u.email));

  // ---------- DELETE：remove 传实体，delete 传条件 ----------
  const removed = await repo.remove(saved);
  console.log('remove 完成（实体 id 仍在内存里）:', removed.email);
  const deleted = await repo.delete({ email });
  console.log('delete 受影响行数:', deleted.affected);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
```

实测输出（节选）：

```
insert 受影响行数: 1 生成 id: { id: '131071' }
save 后余额: 88.88 版本号: 2
delete 受影响行数: 0
```

`insert` 与 `save` 的区别：`insert` 只插入并返回生成的 id；`save` 接管完整生命周期——实体没 id 就插入、有 id 就更新，更新时自动带上 `version` 条件。`remove` 传实体、`delete` 传条件，两者返回的 `affected` 语义一致（进阶篇讲过：命中 0 行 = 目标不存在）。

## 关联与 N+1

`relations` 一次 JOIN 带全关联数据：

> 摘自 `code/orm-demo/src/03-relations.ts`（运行：`npm run relations`）

```ts
import { In } from 'typeorm';
import { bootstrap } from './data-source';
import { Order } from './entity/Order';
import { OrderItem } from './entity/OrderItem';
import { User } from './entity/User';

/** 关联加载：relations 一次 JOIN 带全，避免手写 JOIN，也避免 N+1 */
async function main() {
  const ds = await bootstrap();
  const orders = ds.getRepository(Order);
  const users = ds.getRepository(User);

  // ---------- N:1：订单带上下单用户（一条 JOIN 完成） ----------
  const withUser = await orders.find({
    relations: { user: true },
    take: 3,
    order: { id: 'ASC' },
  });
  for (const o of withUser) {
    console.log(`订单 ${o.id} 金额 ${o.amount} => 用户 ${o.user?.username}`);
  }

  // ---------- 1:N：用户带上他的订单 ----------
  const firstUser = await users.findOneByOrFail({ id: withUser[0].user!.id });
  const hisOrders = await orders.find({
    where: { userId: firstUser.id },
    order: { createdAt: 'DESC' },
    take: 5,
  });
  console.log(`用户 ${firstUser.username} 最近订单:`, hisOrders.map((o) => `${o.id}(${o.amount})`));

  // ---------- 两层关联：明细 -> 商品（JOIN 链） ----------
  const withItems = await orders.findOne({
    where: { id: withUser[0].id },
    relations: { items: { product: true } },
  });
  console.log(
    '订单明细:',
    withItems?.items?.map((i: OrderItem) => `${i.product?.name} x${i.quantity}`),
  );

  // ---------- 反例提示：循环里逐条查（N+1） ----------
  // 不要：for (const id of ids) await repo.findOneBy({ id })
  // 要：await repo.find({ where: { id: In(ids) } })一次带回
  const ids = hisOrders.slice(0, 3).map((o) => o.userId);
  const batch = await users.find({ where: { id: In(ids) } });
  console.log(`In 批量查 ${ids.length} 个用户，一次查询返回 ${batch.length} 行`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
```

实测输出：

```
订单 1 金额 167.49 => 用户 user_2
订单明细: [ '商品_1 x2', '商品_1 x3' ]
```

要点：`relations: { user: true }` 生成 LEFT JOIN 一次带全，不是查 N 次；`items: { product: true }` 链式两层关联；循环里逐条 `findOneBy` 就是进阶篇讲的 N+1，用 `In(ids)` 批量替换。

## QueryBuilder：SQL 视角写 ORM

条件对象表达不了的场景（动态筛选、聚合、子查询）用 QueryBuilder：

> 摘自 `code/orm-demo/src/04-querybuilder.ts`（运行：`npm run querybuilder`）

```ts
import { bootstrap } from './data-source';
import { Order } from './entity/Order';
import { OrderItem } from './entity/OrderItem';
import { User } from './entity/User';

/** QueryBuilder：动态条件、分页、聚合——SQL 视角写 ORM */
async function main() {
  const ds = await bootstrap();
  const orders = ds.getRepository(Order);
  const users = ds.getRepository(User);

  // ---------- 动态条件：像拼 WHERE 一样逐个 andWhere ----------
  const recent = await orders
    .createQueryBuilder('o')
    .where('o.status = :status', { status: 1 })
    .orderBy('o.createdAt', 'DESC')
    .take(5)
    .getMany();
  console.log('状态1的最近5单:', recent.map((o) => `${o.id}(${o.amount})`));

  // ---------- 分页：getManyAndCount 自动多跑一条 COUNT ----------
  const [list, total] = await orders
    .createQueryBuilder('o')
    .orderBy('o.id', 'ASC')
    .skip(10) // OFFSET 10
    .take(5) // LIMIT 5
    .getManyAndCount();
  console.log(`第3页（每页5条）: ${list.map((o) => o.id)}，总行数 ${total}`);

  // ---------- 聚合：对照《MySQL 进阶》关联聚合 SQL（JOIN + GROUP BY） ----------
  const top = await orders
    .createQueryBuilder('o')
    .select('u.username', 'username')
    .addSelect('COUNT(o.id)', 'order_cnt')
    .addSelect('SUM(o.amount)', 'total_amount')
    .innerJoin('o.user', 'u') // 用关系路径 JOIN，TypeORM 自动拼 ON 条件
    .groupBy('u.id')
    .orderBy('order_cnt', 'DESC')
    .limit(5)
    .getRawMany();
  console.log('下单最多的前5个用户:');
  for (const r of top) {
    console.log(`  ${r.username}  ${r.order_cnt} 单  合计 ${r.total_amount}`);
  }

  // ---------- 子查询：买过某个商品的用户（EXISTS 语义） ----------
  const buyers = await users
    .createQueryBuilder('u')
    .where((qb2) => {
      const sub = qb2
        .subQuery()
        .select('oi.orderId')
        .from(OrderItem, 'oi')
        .where('oi.productId = :pid')
        .getQuery();
      return `u.id IN ${sub}`;
    })
    .setParameters({ pid: 1 })
    .take(5)
    .getMany();
  console.log('买过 1 号商品的用户（前5）:', buyers.map((u) => u.username));
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
```

实测输出（节选）：

```
第3页（每页5条）: 11,12,13,14,15，总行数 10000
下单最多的前5个用户:
  user_2  1 单  合计 167.49
买过 1 号商品的用户（前5）: [ 'user_1001', 'user_2001', 'user_3001', 'user_4001', 'user_5001' ]
```

三个对照：《MySQL 进阶》的关联聚合 SQL 在这里变成 `innerJoin('o.user', 'u') + groupBy`；`getManyAndCount` 自动补一条 `COUNT(*)`；参数绑定时用 `:name` 占位，`.setParameters()` 统一传入，同样是防注入的参数化写法。

## 事务与锁

三种写法，全部对照进阶篇：

> 摘自 `code/orm-demo/src/05-transaction.ts`（运行：`npm run transaction`）

```ts
import { bootstrap } from './data-source';
import { BalanceLog } from './entity/BalanceLog';
import { Product } from './entity/Product';
import { User } from './entity/User';

/** 事务与锁：transaction() 回调、悲观锁 pessimistic_write、乐观锁条件更新 */
async function main() {
  const ds = await bootstrap();

  // ---------- 事务一：转账（扣余额 + 记流水，要么都成要么都不成） ----------
  await ds.transaction(async (manager) => {
    const user = await manager.findOneByOrFail(User, { id: '1' });
    user.balance = String(Number(user.balance) - 50);
    await manager.save(user); // 事务内 save：manager 与外层共享同一个连接
    await manager.insert(BalanceLog, {
      userId: user.id,
      changeAmount: '-50.00',
      type: 'pay',
    });
    console.log('转账事务已提交: 用户1 余额', user.balance);
  });
  // 中途任何一步抛错，上面所有写入一起回滚——对照进阶篇 ACID 一节

  // ---------- 事务二：悲观锁扣库存（FOR UPDATE 的 ORM 写法） ----------
  await ds.transaction(async (manager) => {
    // pessimistic_write 会给命中行加排他锁：并发下其他事务拿不到锁会等待
    const product = await manager.findOne(Product, {
      where: { id: '1' },
      lock: { mode: 'pessimistic_write' },
    });
    if (!product || product.stock < 1) {
      throw new Error('售罄');
    }
    product.stock -= 1;
    await manager.save(product);
    console.log('悲观锁扣库存成功: 商品1 剩余', product.stock);
  });

  // ---------- 事务三：乐观锁（条件更新 WHERE version = 旧值） ----------
  // 两个"并发请求"基于同一快照改同一行：第一个提交成功，第二个 version 不匹配 affected=0。
  // save() 里的 @VersionColumn 会自动维护 version 递增（见 02-crud），但显式的条件更新才是防并发覆盖的关键。
  const productRepo = ds.getRepository(Product);
  const snapshot = (await productRepo.findOneByOrFail({ id: '2' })).version; // 两个请求共用的旧版本
  const r1 = await productRepo
    .createQueryBuilder()
    .update(Product)
    .set({ stock: () => 'stock - 1', version: snapshot + 1 })
    .where('id = :id AND version = :version', { id: '2', version: snapshot })
    .execute();
  console.log(`请求1 条件更新 affected=${r1.affected}（成功，version ${snapshot} -> ${snapshot + 1}）`);
  const r2 = await productRepo
    .createQueryBuilder()
    .update(Product)
    .set({ stock: () => 'stock - 1', version: snapshot + 1 })
    .where('id = :id AND version = :version', { id: '2', version: snapshot })
    .execute();
  console.log(
    r2.affected === 0
      ? `请求2 条件更新 affected=0（乐观锁生效：version 已变，需重读最新数据再重试）`
      : '请求2 意外成功',
  );
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
```

实测输出：

```
转账事务已提交: 用户1 余额 730.32
悲观锁扣库存成功: 商品1 剩余 119
请求1 条件更新 affected=1（成功，version 1 -> 2）
请求2 条件更新 affected=0（乐观锁生效：version 已变，需重读最新数据再重试）
```

- `ds.transaction(async (manager) => {...})`：事务回调里的所有操作必须用 `manager`（EntityManager），它和事务共享同一个连接；在回调里用外层 `ds` 的 Repository 会**脱离事务**
- `lock: { mode: 'pessimistic_write' }` 就是 `SELECT ... FOR UPDATE`，对应进阶篇库存扣减的悲观锁
- 乐观锁是普通 UPDATE 加 `WHERE version = 旧值`，`affected = 0` 即冲突——实测里第二个请求拿旧版本提交被拒

## 迁移

`synchronize: true` 只配本地调试。表结构变更走迁移：**每个变更是一个带时间戳的类，up() 应用、down() 回滚**，按序执行并记录到迁移表。最小演示——用 QueryRunner 手工执行一次"建表 → 写数据 → 放弃改动"：

> 摘自 `code/orm-demo/src/06-migration.ts`（运行：`npm run migration`）

```ts
import { bootstrap } from './data-source';

/**
 * 迁移的最小演示：用 QueryRunner 手工执行一次"建表 -> 写数据 -> 放弃改动"。
 * 真实项目用 TypeORM CLI + migration 文件管理（见操作篇「迁移」一节）。
 */
async function main() {
  const ds = await bootstrap();
  const qr = ds.createQueryRunner();

  try {
    await qr.startTransaction();
    await qr.query(
      `CREATE TABLE IF NOT EXISTS migration_demo (
         id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
         name VARCHAR(64) NOT NULL,
         PRIMARY KEY (id)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    );
    await qr.query(`INSERT INTO migration_demo (name) VALUES ('演示行')`);
    const rows = await qr.query(`SELECT COUNT(*) AS total FROM migration_demo`);
    console.log('事务内 migration_demo 行数:', rows[0].total);

    await qr.rollbackTransaction(); // 演示回滚：真实迁移这里是 commitTransaction
    const after = await qr.query(`SELECT COUNT(*) AS total FROM migration_demo`);
    console.log('回滚后行数（CREATE TABLE 是 DDL，不受事务回滚）:', after[0].total);
    await qr.query(`DROP TABLE migration_demo`);
    console.log('演示表已清理');
  } finally {
    await qr.release();
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
```

实测输出（注意 DDL 的坑）：

```
事务内 migration_demo 行数: 1
回滚后行数（CREATE TABLE 是 DDL，不受事务回滚）: 1
演示表已清理
```

`CREATE TABLE` 是 DDL，在 MySQL 里**隐式提交**——回滚事务救不了它，所以真实迁移宁可"先建新表再切"，也不要把 DDL 塞进和 DML 同一个事务里。

CLI 工作流（生产标准做法）：`typeorm migration:generate` 对比实体与库自动生成迁移文件 → `migration:run` 按序执行 → 每次执行记录进 `migrations` 表，重复跑会被跳过。

## 生产实践清单

- **连接池**：`poolSize` 不是越大越好——MySQL 的 `max_connections` 是硬上限，池越大上下文切换越重；10~20 起步，压测调
- **synchronize 必须关**：生产 `false`，变更走迁移；否则一次实体改动可能直接改生产表
- **慢查询**：给 DataSource 挂日志（`logging: ['error']` + 自定义 logger 打印慢查询），配合进阶篇 `EXPLAIN` 排查
- **重连**：mysql2 池自带断线重连；应用层再对 `ER_CONNECTION_TIMEDOUT`、`ER_LOCK_WAIT_TIMEOUT` 类错误做重试
- **金额**：DECIMAL 返回字符串，别让 ORM 自动转数字——精度问题在钱上不可接受（基础篇惯例的重申）

## 配套代码

| 工程/脚本 | 运行命令 | 对应小节 |
| --- | --- | --- |
| `code/MySQL 基础/src/db.js` | （被四个脚本共用） | mysql2 原生速览：连接池封装 |
| `code/MySQL 基础/src/select.js` 等 | `npm run select/insert/update/delete/join` | mysql2 原生速览：CRUD 与 JOIN |
| `code/orm-demo/src/data-source.ts` | （被全部脚本共用） | 连接与 DataSource |
| `code/orm-demo/src/entity/*.ts` | （实体定义） | 实体与列映射 |
| `code/orm-demo/src/01-connect.ts` | `npm run connect` | 连接与 DataSource |
| `code/orm-demo/src/02-crud.ts` | `npm run crud` | CRUD |
| `code/orm-demo/src/03-relations.ts` | `npm run relations` | 关联与 N+1 |
| `code/orm-demo/src/04-querybuilder.ts` | `npm run querybuilder` | QueryBuilder |
| `code/orm-demo/src/05-transaction.ts` | `npm run transaction` | 事务与锁 |
| `code/orm-demo/src/06-migration.ts` | `npm run migration` | 迁移 |

运行方式见 `code/orm-demo/README.md`。NestJS 里的完整工程化用法（Module 封装、配置注入）见「NestJS 入门 / 数据库与缓存集成」与「项目实践」。

---
