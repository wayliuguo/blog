# MySQL 操作篇 · TypeORM 全解

《Node.js 后端知识体系》「MySQL 操作篇」的配套工程。数据全部来自《MySQL 进阶》篇首「环境准备」造好的 `mysql_demo` 库（10 万用户 / 1000 商品 / 1 万订单 / 2 万明细），**先造数，再跑本工程**。

一句话定位：**ORM 是 SQL 的封装层，不是替代品**——每个脚本都与进阶篇的手写 SQL 对照着看。

---

## 环境要求

- Node.js 18+
- MySQL 8.0+：先按《MySQL 进阶》篇首环境准备建库建表 + 造数（SQL 在仓库 `node/mysql/code/sql/`）

## 跑起来

```bash
cp .env.example .env   # Docker 方式默认 root/root，本地库改成真实密码
npm install

npm run connect        # 连接与连通性检查
npm run crud           # Repository 增删改查 + 乐观锁 version
npm run relations      # 关联加载（JOIN 链）+ N+1 批量反例
npm run querybuilder   # 动态条件 / 分页 / 聚合 / 子查询
npm run transaction    # 事务回调 / 悲观锁 FOR UPDATE / 乐观锁冲突
npm run migration      # QueryRunner 手工迁移最小演示
```

## 脚本清单

| 脚本 | 演示什么 | 对应操作篇小节 |
| --- | --- | --- |
| `src/data-source.ts` | DataSource：连接池 + 实体注册 + synchronize 的风险 | 连接与 DataSource |
| `src/entity/*.ts` | 五张表的实体定义（列映射 / 关系 / @VersionColumn / decimal 字符串） | 实体与列映射 |
| `src/01-connect.ts` | 初始化、SELECT 1、数据量级确认 | 连接与 DataSource |
| `src/02-crud.ts` | insert / findOneBy / save / update / remove / delete | CRUD |
| `src/03-relations.ts` | relations 一次 JOIN、两层关联、In 批量查（N+1 反例） | 关联与 N+1 |
| `src/04-querybuilder.ts` | 动态 andWhere、skip/take 分页、JOIN 聚合、子查询 | QueryBuilder |
| `src/05-transaction.ts` | transaction() 回调、pessimistic_write、乐观锁冲突 | 事务与锁 |
| `src/06-migration.ts` | QueryRunner 手工建表/回滚（CLI 迁移见文章） | 迁移 |

## 常见问题

**连接失败**：`.env` 的 `DB_PASSWORD` 与真实库不一致（Docker 演示库是 root/root）；报 `ER_ACCESS_DENIED_ERROR` 是密码错，`ECONNREFUSED` 是库没起。

**列名对不上**：实体属性用驼峰，表列是蛇形——用 `@Column({ name: 'user_id' })` 显式映射，别靠大小写转换的默认行为。

**decimal 是字符串**：TypeORM 把 DECIMAL 按字符串返回，避免浮点精度问题；算钱先 `Number()` 转换，或用驱动层的 `decimalNumbers` 选项（有精度风险）。

**synchronize: true 吃库**：本地调试图省事可以开，它会按实体自动改表结构；生产必须 `false` + 迁移，否则一次实体改动可能直接改生产表。
