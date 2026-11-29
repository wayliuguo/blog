# pg-demo

《PostgreSQL 操作篇》配套工程：TypeORM 0.3 + pg 驱动，表结构与种子数据由进阶篇的 `../sql/00-schema.sql` 统一管理（五表：users / products / orders / employees / jobs），实体只做映射，`synchronize: false`。

## 准备

```bash
# ① PostgreSQL 服务（Docker 或本地二进制均可，进阶篇「环境准备」有详细步骤）
#    本机精简版没有 psql，bootstrap 脚本用 pg 驱动代劳建库与造数

# ② 工程
cp .env.example .env   # PG_PASSWORD 等按需改
npm install

# ③ 建库 + 导入 00-schema.sql（幂等：库已存在时跳过建库，schema 可重复执行）
npm run bootstrap
```

## 脚本清单

| 命令 | 脚本 | 内容 | 对应小节 |
| --- | --- | --- | --- |
| `npm run connect` | `src/01-connect.ts` | DataSource 初始化、环境自检、连接池、destroy | 连接管理 |
| `npm run entity` | `src/02-entity-crud.ts` | insert 主键回填、numeric→string、TEXT[]/jsonb 映射、orUpdate（ON CONFLICT） | 实体映射 · CRUD |
| `npm run relation` | `src/03-relations.ts` | relations 关联加载、QueryBuilder join、关联统计 | 关联与 N+1 |
| `npm run querybuilder` | `src/04-querybuilder.ts` | QueryBuilder 组装、递归 CTE / 窗口函数下探、RETURNING、SKIP LOCKED | QueryBuilder · 下探原生 SQL |
| `npm run transaction` | `src/05-transaction.ts` | QueryRunner 事务、条件更新防超卖、FOR UPDATE、40001 重试 | 事务与锁 |
| `npm run migration` | `src/06-migration.ts` | 迁移类 up/down、migrations 表、undoLastMigration | 迁移 |

全部脚本已实跑验证（PostgreSQL 16.4 / Windows 二进制）。
