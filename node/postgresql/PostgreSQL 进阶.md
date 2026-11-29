# PostgreSQL 进阶

## 环境准备

全篇 SQL 都基于同一套演示库（五表电商小场景：用户 / 商品 / 订单 / 组织架构 / 异步任务），先跑下面三步把环境搭起来，之后每个小节的脚本都能直接对跑：

```bash
# ① 起容器（端口 5432，账号 postgres/postgres，启动时自动建库 pg_demo）
docker run -d --name pg-demo -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=pg_demo -p 5432:5432 postgres:16-alpine

# ② 建表 + 种子数据（五表一批导入）
docker exec -i pg-demo psql -U postgres -d pg_demo -v ON_ERROR_STOP=1 -f - < "code/sql/00-schema.sql"

# ③ 验证
docker exec -it pg-demo psql -U postgres -d pg_demo -c "SELECT COUNT(*) FROM orders;"
```

两个注意点：

- **中文与 pg_trgm**：官方 alpine 镜像默认 `en_US.utf8`，本篇 `60-fulltext.sql` 已在该容器里实测，中文 trgm 模糊查询正常命中。只有 `C` locale（如 `initdb --no-locale` 自建库）下中文才不算"字母"，三元组切不出来、相似度检索返回空——遇到空结果先查 locale。
- **顺序执行**：`00-schema.sql` 可重复执行（先 DROP 再建），跑偏了随时重来；`10`~`80` 各脚本相互独立，按小节按需执行。

## 隔离级别：PG 的默认档位比 MySQL 低一档

| 维度 | MySQL InnoDB | PostgreSQL |
|------|--------------|------------|
| 默认隔离级别 | REPEATABLE READ | READ COMMITTED |
| 可重复读 | 默认就有 | 要显式 `SET TRANSACTION ISOLATION LEVEL REPEATABLE READ` |
| 写冲突行为 | 等待行锁 | REPEATABLE READ 下直接报 `could not serialize access` |
| 真可串行化 | 没有（RR 靠间隙锁逼近） | SERIALIZABLE（SSI 实现） |

> 摘自 `code/sql/10-txn-isolation.sql`（psql 逐条执行）

```sql
-- ① 查看默认隔离级别：PG 默认 READ COMMITTED（MySQL 默认 REPEATABLE READ）
SHOW default_transaction_isolation;

-- ② 显式指定隔离级别
BEGIN;
SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
SELECT txid_current() AS tx_id;   -- PG 的 MVCC 用 xmin/xmax 版本号，每事务一个 txid
COMMIT;
```

READ COMMITTED 下，事务里**每条语句都拿新快照**，所以"不可重复读"会真实发生。两个终端各起一个 psql，按脚本注释里的时序对跑一遍：

```sql
-- ③ READ COMMITTED：每条语句都是新快照 → 不可重复读真实存在
--    双会话时序（先跑会话 A 第一步，再跑 B，回来看 A 第二步）：
--
--    会话 A                                        会话 B
--    BEGIN;
--    SELECT stock FROM products WHERE id = 2;     -- 120
--                                                  UPDATE products SET stock = 118 WHERE id = 2;
--                                                  COMMIT;
--    SELECT stock FROM products WHERE id = 2;     -- 118 ← 同一事务两次读不一致
--    COMMIT;
```

结论：**业务里凡是"先读后判断再写"的逻辑，READ COMMITTED 都不够**——要么显式升级隔离级别，要么把判断压进 `UPDATE ... WHERE`（防超卖一节演示），要么用 `FOR UPDATE` 锁住行再判断。

还有一个和 MySQL 心智差异最大的点：PG 的 REPEATABLE READ 遇到写冲突**不排队，直接报错**：

```sql
-- ④ REPEATABLE READ：事务开始后快照固定，写冲突直接报错（不是等）
BEGIN;
SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
SELECT stock FROM products WHERE id = 2;   -- 记住快照
-- （另一会话：UPDATE products SET stock = stock - 1 WHERE id = 2; COMMIT;）
UPDATE products SET stock = stock + 1 WHERE id = 2;   -- 此处会报并发更新错误
ROLLBACK;
```

`ERROR: could not serialize access due to concurrent update`——第一眼像事故，实际是设计：RR 档位下事务基于旧快照改新数据会丢更新，PG 选择让你显式重试，而不是悄悄覆盖。应用层拿到这个错误码（`40001`）就该重试整个事务。

## 行锁家族：FOR UPDATE 不止一种

MySQL 的行锁只有 `FOR UPDATE` 一种姿势，PG 拆成了四档，按"锁多狠"选：

| 锁 | 挡谁 | 典型场景 |
|----|------|----------|
| `FOR UPDATE` | 所有读 + 写 | 结算、扣款，最重的场景 |
| `FOR NO KEY UPDATE` | 写，但**不阻塞外键引用本行的 INSERT** | 改商品信息的同时插入引用它的订单 |
| `FOR SHARE` | 只挡写，读者共存 | 读快照做一致性校验 |
| `FOR UPDATE NOWAIT` | 不等，立即报错 | 快速失败，避免长事务排队 |

```sql
-- 摘自 code/sql/20-lock-skip-locked.sql

-- ① 行锁家族（都在事务里用，COMMIT/ROLLBACK 释放）
BEGIN;
SELECT * FROM products WHERE id = 2 FOR UPDATE;          -- 排他行锁，语义同 MySQL 的 FOR UPDATE
SELECT * FROM products WHERE id = 2 FOR NO KEY UPDATE;   -- 轻一档：不阻塞"引用本行的外键插入"
SELECT * FROM products WHERE id = 2 FOR SHARE;           -- 共享锁：多个读者共存，写者排队
ROLLBACK;

-- ② NOWAIT / SKIP LOCKED：锁被占时的两种"不排队"策略
BEGIN;
SELECT * FROM products WHERE id = 2 FOR UPDATE NOWAIT;   -- 立即报错，适合快速失败
ROLLBACK;
```

`FOR NO KEY UPDATE` 是高并发业务表的常用档位：订单流程里"改商品行 + 插入引用商品的订单明细"可以并行，锁等待显著变少。

## SKIP LOCKED 任务队列：不引入 MQ 也能做异步

定时任务、消息通知这类轻量异步，PG 原生就能扛：多个 worker 并发抢任务，`SKIP LOCKED` 保证谁抢到谁处理，**互不阻塞、互不重复**。

```sql
-- 摘自 code/sql/20-lock-skip-locked.sql

-- ③ 生产场景：SKIP LOCKED 任务队列——多 worker 并发抢任务，互不阻塞、互不重复
--    这是 PG 面试与生产双高频：比"轮询 + 状态位"少了竞态，比引入 MQ 少一个组件
BEGIN;
UPDATE jobs SET status = 'running', locked_by = 'worker-1'
WHERE id = (
    SELECT id FROM jobs
    WHERE status = 'pending'
    ORDER BY id
    FOR UPDATE SKIP LOCKED   -- 跳过已被其他 worker 锁住的行，不等待
    LIMIT 1
)
RETURNING id, payload;       -- RETURNING：一条语句同时拿到"我抢到了哪条任务"
COMMIT;

-- worker 处理完后标记完成（带 locked_by 防止误改别人抢的任务）
UPDATE jobs SET status = 'done' WHERE id = 1 AND locked_by = 'worker-1';

SELECT id, status, locked_by FROM jobs ORDER BY id;
```

三个细节决定这段 SQL 的生产可用性：

1. `FOR UPDATE SKIP LOCKED` 放在**子查询**里，外层 `UPDATE` 是原子操作——没有"先 SELECT 再 UPDATE"的空窗
2. `RETURNING` 让"抢任务"和"知道抢到了什么"一次往返完成
3. 标记完成时带上 `locked_by`，防止 worker 崩溃后任务被超时回收再派发时误标

和 MySQL 方案的差别：MySQL 里这套逻辑要 `SELECT ... FOR UPDATE` + `UPDATE` 两步（或乐观锁重试），PG 一条语句搞定；任务量大到单库写瓶颈时才需要升级到 MQ。另外，定时任务防重入还有一个不依赖行数据的武器：

```sql
-- 摘自 code/sql/20-lock-skip-locked.sql

-- ④ advisory lock：与行数据无关的应用级锁（定时任务防重入常用）
SELECT pg_try_advisory_lock(12345) AS got_lock;    -- true = 抢到；false = 被别的会话持有
SELECT pg_advisory_unlock(12345);                  -- 释放
-- 会话断开时自动释放，不需要显式 unlock，比基于表的锁轻量
```

## 子查询实战：EXISTS、NOT IN 的 NULL 坑与关联子查询

先看优化器怎么对待 `IN` 和 `EXISTS`：

```sql
-- 摘自 code/sql/30-subquery.sql

-- ① EXISTS vs IN：语义等价，看计划里谁走了索引
EXPLAIN ANALYZE
SELECT * FROM users
WHERE id IN (SELECT user_id FROM orders WHERE amount > 300);

EXPLAIN ANALYZE
SELECT * FROM users u
WHERE EXISTS (
    SELECT 1 FROM orders o
    WHERE o.user_id = u.id AND o.amount > 300
);
-- PG 优化器会自动把 IN 改写成 semi-join，两者计划通常一致；
-- 区别在边界行为：IN 遇到 NULL 的三值逻辑坑（NOT IN + NULL 恒空集），EXISTS 无此问题。
```

和 MySQL 一样，`NOT IN` 遇到 NULL 是全 SQL 最阴的坑：子查询只要有一行 NULL，整个 `NOT IN` 返回空集，一行都不剩。**写成 `NOT EXISTS` 是肌肉记忆级的习惯**：

```sql
-- 摘自 code/sql/30-subquery.sql

-- ② NOT IN 的 NULL 坑（PG 与 MySQL 通用）
SELECT * FROM users
WHERE id NOT IN (SELECT user_id FROM orders WHERE amount > 999);  -- 子查询无 NULL，结果正常
-- 若子查询可能返回 NULL（LEFT JOIN 之类），NOT IN 整体返回空集，
-- 用 NOT EXISTS 或 LEFT JOIN ... IS NULL 替代：
SELECT * FROM users u
WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.user_id = u.id AND o.amount > 999);
```

关联子查询和"买了又买"推荐这两个生产案例，PG 写法与《MySQL 进阶》几乎一致，只多一个 CTE 风格的偏好：

```sql
-- 摘自 code/sql/30-subquery.sql

-- ③ 关联子查询：外层每行触发一次内层求值
SELECT p.name,
       (SELECT COUNT(*) FROM orders o WHERE o.product_id = p.id) AS sold
FROM products p
ORDER BY sold DESC, p.id
LIMIT 3;
-- 预期：机械键盘 4 单 / 无线鼠标 3 单 / 扩展坞 2 单

-- ④ 生产案例：买了又买（与《MySQL 进阶》同案例，PG 写法对照）
-- alice(1) 买过 2/3/5，看过 2、3、5 的人还买了什么
WITH my_items AS (
    SELECT product_id FROM orders WHERE user_id = 1
),
co_buyers AS (
    SELECT DISTINCT user_id FROM orders
    WHERE product_id IN (SELECT product_id FROM my_items)
      AND user_id <> 1
)
SELECT p.id, p.name, COUNT(*) AS co_buy_count
FROM orders o
JOIN products p ON p.id = o.product_id
WHERE o.user_id IN (SELECT user_id FROM co_buyers)
  AND o.product_id NOT IN (SELECT product_id FROM my_items)
GROUP BY p.id, p.name
ORDER BY co_buy_count DESC;
-- 预期：摄像头 / 显示支架 / 降噪耳机 / 麦克风 各 1 次（演示数据量小）
```

## 递归 CTE：树形查询一行 SQL 搞定

组织架构、评论楼中楼、分类树——凡是"表里存 `parent_id`，要查整棵树"的需求，MySQL 8.0 之前要应用层递归，PG 和 MySQL 8.0+ 都用 `WITH RECURSIVE`：

```sql
-- 摘自 code/sql/40-cte-window.sql

-- ① 递归 CTE：组织架构树（面试高频）
WITH RECURSIVE tree AS (
    -- 锚点：根节点
    SELECT id, name, manager_id, 0 AS depth, name::text AS path
    FROM employees
    WHERE manager_id IS NULL
    UNION ALL
    -- 递归：孩子挂在父亲下面，depth 加一，path 拼接
    SELECT e.id, e.name, e.manager_id, t.depth + 1, t.path || ' → ' || e.name
    FROM employees e
    JOIN tree t ON e.manager_id = t.id
)
SELECT depth, id, name, path FROM tree ORDER BY depth, id;
-- 预期 7 行：CEO depth=0，两位总监 depth=1，四个组 depth=2，path 带完整链路
```

三个要点：

1. **锚点 + 递归段**的结构：`UNION ALL` 上面是"树的根"，下面是"怎么往下走"
2. `depth` 和 `path` 是随行携带的中间状态，`path` 还能用来做面包屑
3. 数据成环（A 的 manager 是 B，B 的 manager 是 A）会**无限递归**——生产上给递归段加 `WHERE t.depth < 20` 之类的保险丝

## 报表两段式：先聚合再开窗

窗口函数**算不了 GROUP BY 之后的聚合结果**——这是新手最常见的报错来源。解法是经典两段式：先聚合成 CTE，再在聚合结果上开窗：

```sql
-- 摘自 code/sql/40-cte-window.sql

-- ② 报表：按天统计销售额 + LAG 算环比
--    窗口函数算不了 GROUP BY 之后的聚合值，先聚合成 CTE 再开窗（经典两段式）
WITH daily AS (
    SELECT created_at::date AS day, SUM(amount) AS total
    FROM orders
    GROUP BY day
)
SELECT day,
       total,
       LAG(total) OVER (ORDER BY day) AS prev_day,
       ROUND(
           (total - LAG(total) OVER (ORDER BY day))
           / NULLIF(LAG(total) OVER (ORDER BY day), 0) * 100, 1
       ) AS pct
FROM daily
ORDER BY day;
```

`LAG` 取"上一行的值"，配合 `NULLIF` 防除零——环比、同比、留存这类指标都是这一个套路的变体。

再记两个 PG 特有的语法糖，MySQL 里同需求要绕窗口函数：

```sql
-- 摘自 code/sql/40-cte-window.sql

-- ③ DISTINCT ON：PG 特有，"每组取一条"的最短写法
--    MySQL 里同需求要用 ROW_NUMBER() 窗口，PG 一行搞定：每个分类取最贵的商品
SELECT DISTINCT ON (category)
       category, name, price
FROM products
ORDER BY category, price DESC;
-- 预期：配件→扩展坞 269 / 外设→机械键盘 399 / 音频→降噪耳机 899

-- ④ FILTER：PG 特有的条件聚合，比 CASE WHEN 清爽
SELECT category,
       COUNT(*)                                              AS all_orders,
       COUNT(*) FILTER (WHERE amount >= 300)                 AS big_orders,
       SUM(amount) FILTER (WHERE status = 'paid')            AS paid_total
FROM orders o
JOIN products p ON p.id = o.product_id
GROUP BY category
ORDER BY category;
```

`DISTINCT ON (分类) ... ORDER BY 分类, 排序键` 的读法："按分类分组，每组取排序后的第一行"。`FILTER` 则让多指标报表不再满屏 `CASE WHEN`。

## 分区表：大表的物理切分与秒级归档

订单表上亿行之后，B-Tree 再优化也是一整块大表。分区把表在物理上切开，查询裁剪、归档都变成轻操作：

```sql
-- 摘自 code/sql/50-partition.sql

-- ① 建分区表：订单按月 RANGE 分区（生产大表标配）
DROP TABLE IF EXISTS orders_part CASCADE;
CREATE TABLE orders_part (
    id         BIGSERIAL,
    user_id    INT NOT NULL,
    product_id INT NOT NULL,
    amount     NUMERIC(10,2) NOT NULL,
    status     TEXT NOT NULL DEFAULT 'paid',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (id, created_at)          -- 分区键必须包含在主键里
) PARTITION BY RANGE (created_at);

-- 按月建分区（生产上用 pg_partman 或定时任务自动建下个月的）
CREATE TABLE orders_part_2026_10 PARTITION OF orders_part
    FOR VALUES FROM ('2026-10-01') TO ('2026-11-01');
CREATE TABLE orders_part_2026_11 PARTITION OF orders_part
    FOR VALUES FROM ('2026-11-01') TO ('2026-12-01');
CREATE TABLE orders_part_2026_12 PARTITION OF orders_part
    FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');
-- 兜底分区：没对上任何分区的数据进这里（防插入报错）
CREATE TABLE orders_part_default PARTITION OF orders_part DEFAULT;
```

插入与应用层完全透明——数据按分区键自动路由；查询只要带上分区键，计划就只扫对应分区：

```sql
-- 摘自 code/sql/50-partition.sql

-- ② 插入自动路由：不用关心落到哪个分区
INSERT INTO orders_part (user_id, product_id, amount, created_at)
VALUES (1, 2, 399.00, '2026-11-05 10:00+08'),
       (2, 3, 199.00, '2026-12-01 09:00+08'),
       (3, 6, 899.00, '2027-01-15 12:00+08');   -- 超出已建分区 → 落 default

SELECT tableoid::regclass AS partition, id, user_id, created_at
FROM orders_part ORDER BY id;
-- 预期：三行分别落在 orders_part_2026_11 / _2026_12 / _default

-- ③ 分区裁剪（partition pruning）：查询带分区键，只扫对应分区
EXPLAIN SELECT * FROM orders_part
WHERE created_at >= '2026-11-01' AND created_at < '2026-12-01';
-- 预期计划里只出现 orders_part_2026_11 一个分区，其他分区直接不进计划

-- ④ 归档：整分区 detach 秒级下线旧数据（比 DELETE 快几个量级）
-- ALTER TABLE orders_part DETACH PARTITION orders_part_2026_10;
-- detach 后该表变成普通表，可归档到冷存储或直接 DROP
```

两条生产红线：

1. **分区键必须进主键**——这是语法约束，设计表时就把 `created_at` 想进主键
2. **查询必须带分区键**——不带分区键的查询会扫所有分区，分区反而变慢

对比 MySQL：两者都有 RANGE 分区，PG 的优势在分区上的**部分索引/表达式索引每个分区独立生效**、`DETACH` 归档更灵活；MySQL 的优势在生态工具更成熟。新建大表选谁都要分区，区别不大。

## 全文检索与模糊搜索：英文 tsvector、中文 pg_trgm

先说清边界：**PG 内置分词器不认中文**（中文要装 zhparser 扩展，或者干脆上 ES）。所以中文场景的主力其实是 pg_trgm。

```sql
-- 摘自 code/sql/60-fulltext.sql

-- ① 英文全文检索：生成列 + GIN 索引
ALTER TABLE products ADD COLUMN search tsvector
    GENERATED ALWAYS AS (to_tsvector('english', description_en)) STORED;

CREATE INDEX idx_products_search ON products USING GIN (search);

-- @@ 全文匹配操作符：& 与 / | 或
SELECT name, description_en FROM products
WHERE search @@ to_tsquery('english', 'wireless & mouse');
-- 预期命中：无线鼠标

SELECT name FROM products
WHERE search @@ to_tsquery('english', 'usb | fast');
-- 预期命中：USB-C 充电线、扩展坞、桌面音箱（"usb powered"）
```

`GENERATED ALWAYS AS ... STORED` 是生成列：tsvector 由源文本自动维护，写入零心智负担。GIN 索引让 `@@` 走倒排，不再逐行分词。

中文模糊搜索用 pg_trgm——它把字符串切成三元组建倒排，**对中文完全可用**，且让前导通配的 `ILIKE` 也能走索引。但有一个 locale 前提：**pg_trgm 依赖数据库 locale 识别"字母"，`C` locale 下中文字符不算字母，三元组切不出来，相似度检索直接返回空**（官方 alpine 镜像默认 `en_US.utf8`，实测正常；`initdb --no-locale` 自建的库就会踩这个坑）。Linux/Docker 用 `zh_CN.UTF-8` 或 utf8 系，Windows 用 ICU（`initdb --locale-provider=icu --icu-locale=zh-Hans-CN`）：

```sql
-- 摘自 code/sql/60-fulltext.sql

-- ② pg_trgm：三元组模糊匹配，给 ILIKE '%关键词%' 提速（中文可用）
-- ⚠️ 前提：数据库 locale 必须能识别中文字符（C locale 下中文不算"字母"，
--    三元组切不出来 → 相似度/加速全部失效）。
--    Linux/Docker 用 zh_CN.UTF-8；Windows 用 ICU：initdb --locale-provider=icu --icu-locale=zh-Hans-CN
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX idx_products_name_trgm ON products USING GIN (name gin_trgm_ops);

EXPLAIN SELECT * FROM products WHERE name ILIKE '%支架%';
-- 注意：本演示表只有 10 行，优化器仍选 Seq Scan（全表扫 10 行比索引快，正确决策）；
-- 表到万级行以上，同样查询变成 Bitmap Index Scan on idx_products_name_trgm

SELECT name, similarity(name, '显示器支架') AS sim
FROM products
WHERE name % '显示器支架'          -- % 操作符：trgm 相似度检索（阈值 pg_trgm.similarity_threshold，默认 0.3）
ORDER BY sim DESC;
-- 预期：显示器支架 1.0；"笔记本支架"与输入只共享一个三元组，相似度低于 0.3 被过滤——
-- 想召回更多结果就调低阈值：SET pg_trgm.similarity_threshold = 0.2
```

决策模型一句话：**英文内容站内搜 → tsvector；中文模糊（商品名、地址、姓名）→ pg_trgm，不引入新组件；分词和相关度要求高 → zhparser / ES**。

## 索引失效与调优：PG 上的四类经典场景

MySQL 进阶里讲的三类失效（函数包裹、隐式转换、LIKE 前缀）在 PG 上的表现不完全一样——**PG 是强类型，隐式转换那类坑少一半，但函数包裹和 LIKE 前缀照旧**：

```sql
-- 摘自 code/sql/70-index-fail.sql

-- ① 函数包裹索引列 → B-Tree 失效；用表达式索引解决
EXPLAIN SELECT * FROM users WHERE upper(email) = 'ALICE@DEMO.COM';
-- 预期：Seq Scan（email 上有 UNIQUE 索引，但 upper(email) 匹配不上）

CREATE INDEX idx_users_email_upper ON users (upper(email));
EXPLAIN SELECT * FROM users WHERE upper(email) = 'ALICE@DEMO.COM';
-- 注意：本演示表只有 5 行，建完索引仍可能 Seq Scan（小表全表扫更快，正确决策）；
-- 表到万级行以上同样查询变成 Bitmap Index Scan on idx_users_email_upper
-- MySQL 的解法一样是函数索引，PG 从 9.x 就有且语法更自然

-- ② 前导通配 LIKE/ILIKE '%x%' → B-Tree 失效；pg_trgm 解决（见 60 脚本）
--    没有 trgm 索引时必然 Seq Scan：
EXPLAIN SELECT * FROM products WHERE name ILIKE '%支架%';
DROP INDEX IF EXISTS idx_products_name_trgm;
CREATE INDEX idx_products_name_trgm ON products USING GIN (name gin_trgm_ops);
EXPLAIN SELECT * FROM products WHERE name ILIKE '%支架%';
-- 注意：本演示表只有 10 行，优化器建完索引仍选 Seq Scan——全表扫 10 行比走索引还快，
-- 这是正确决策；表到万级行以上，同样查询变成 Bitmap Index Scan on idx_products_name_trgm
```

关于隐式转换，PG 和 MySQL 的差别是**报错方向**：MySQL 里字符串列和数字比较会静默转换、索引失效；PG 直接报类型错误或拒绝执行——坑在编译期暴露，不在生产深夜暴露。

PG 特有的两类"慢"，根源不在索引而在表本身：

```sql
-- 摘自 code/sql/70-index-fail.sql

-- ③ 统计信息过期：估算行数偏差大，优化器选错计划
--    大批量导入/删改后手动 ANALYZE（autovacuum 也会顺带做，但大导入后等不及）
ANALYZE products;
ANALYZE orders;

-- ④ 表膨胀：UPDATE/DELETE 产生死元组，查询越扫越慢
--    先看表里死元组占比（pg_stat_user_tiles 不需要扩展）：
SELECT relname, n_live_tup, n_dead_tup,
       ROUND(n_dead_tup * 100.0 / GREATEST(n_live_tup + n_dead_tup, 1), 1) AS dead_pct,
       last_autovacuum
FROM pg_stat_user_tables
WHERE relname IN ('products', 'orders', 'jobs');
-- dead_pct 高 + last_autovacuum 很久以前 → 手动 VACUUM 或检查 autovacuum 配置
```

这是《基础》篇 MVCC/VACUUM 一节的落地动作：**查询越来越慢、EXPLAIN 却没毛病时，第一反应查死元组占比**。PG 的慢有一半不是 SQL 写错，是表膨胀。

最后是调优心法，`ANALYZE, BUFFERS` 两个开关让计划自带真实耗时和缓存命中：

```sql
-- 摘自 code/sql/70-index-fail.sql

-- ⑥ 调优心法（与 MySQL 进阶通用，PG 特有两条）
-- 看计划：EXPLAIN (ANALYZE, BUFFERS) 比裸 EXPLAIN 多给真实耗时和缓存命中
EXPLAIN (ANALYZE, BUFFERS)
SELECT o.*, p.name FROM orders o JOIN products p ON p.id = o.product_id WHERE o.user_id = 1;
```

## 生产实战：库存扣减防超卖（PG 版）

《MySQL 进阶》用 `FOR UPDATE` 悲观锁讲过这个场景，PG 的解法多两样东西：`RETURNING` 和部分唯一索引。先看默认首选——**条件更新**，把"够不够"压进 WHERE，原子性由行锁保证：

```sql
-- 摘自 code/sql/80-stock-guard.sql

-- ① 条件更新（乐观方案，默认首选）：把"够不够"压进 WHERE，原子性由行锁保证
UPDATE products SET stock = stock - 1
WHERE id = 2 AND stock >= 1
RETURNING stock;      -- RETURNING 拿扣减后的最新库存，省一次回读
-- 预期：返回 119；并发请求里抢不到行锁的会排队，排队后重新评估 WHERE 条件，
-- 库存不足时 affected rows = 0 → 业务层返回"售罄"
```

`RETURNING` 是 PG 对"改完还要回读"这类流程的直接回应：UPDATE/INSERT/DELETE 都能带回结果行，省一次网络往返。业务判断复杂时才上悲观锁：

```sql
-- 摘自 code/sql/80-stock-guard.sql

-- ② FOR UPDATE 悲观锁：读-判-扣在同一个锁内（业务判断复杂时用）
BEGIN;
SELECT stock FROM products WHERE id = 2 FOR UPDATE;   -- 其他事务的 FOR UPDATE 在此排队
-- 应用层：if (stock < qty) { ROLLBACK; return '售罄' }
UPDATE products SET stock = stock - 1 WHERE id = 2;
COMMIT;
-- 与 MySQL 差异：MySQL InnoDB 同样可行；PG 有更轻的 FOR NO KEY UPDATE，
-- 不阻塞"引用本行的外键插入"（比如同时插入 order_items），高并发下锁等待更少

-- ③ 幂等：同一用户对同一商品的"待支付订单"只能有一条（部分唯一索引，PG 特色）
CREATE UNIQUE INDEX idx_orders_pending_uniq
    ON orders (user_id, product_id)
    WHERE status = 'pending';
-- 只对 pending 行生效：支付完成后 status 变 paid，用户可以再次下单，
-- MySQL 用完整唯一索引做这件事时要把状态并进索引列，PG 的 WHERE 条件干净得多
```

幂等约束是防超卖的最后一道防线——前端重复点击、消息重复消费、接口重试，最后都撞在这把锁上。

```sql
-- 摘自 code/sql/80-stock-guard.sql

INSERT INTO orders (user_id, product_id, qty, amount, status)
VALUES (1, 2, 1, 399.00, 'pending');
INSERT INTO orders (user_id, product_id, qty, amount, status)
VALUES (1, 2, 1, 399.00, 'pending');
-- 预期：第二条报 duplicate key value violates unique constraint "idx_orders_pending_uniq"
```

## 在 Node 里怎么用（速览）

本篇的 SQL 都能在任何 Node 驱动里原样执行，日常只记四件事：

```js
// 示意片段：node-postgres 连接池 + 参数化 + 事务
import pg from 'pg'
const pool = new pg.Pool({ connectionString: 'postgres://postgres:postgres@localhost:5432/pg_demo' })

// ① 参数化查询：占位符是 $1/$2，防注入
const { rows } = await pool.query(
  'SELECT id, name, price FROM products WHERE category = $1 LIMIT 10',
  ['外设']
)

// ② RETURNING：UPDATE/INSERT 直接拿回结果行
const { rows: [updated] } = await pool.query(
  'UPDATE products SET stock = stock - 1 WHERE id = $1 AND stock >= 1 RETURNING stock',
  [2]
)
if (!updated) throw new Error('售罄')

// ③ 事务：从池里借一个 client，BEGIN/COMMIT 都发在同一个 client 上
const client = await pool.connect()
try {
  await client.query('BEGIN')
  const r = await client.query(
    'UPDATE products SET stock = stock - 1 WHERE id = $1 AND stock >= 1 RETURNING stock', [2])
  if (r.rowCount === 0) throw new Error('售罄')
  await client.query(
    'INSERT INTO orders (user_id, product_id, qty, amount) VALUES ($1, $2, 1, $3)',
    [1, 2, 399.00]
  )
  await client.query('COMMIT')
} catch (e) {
  await client.query('ROLLBACK')
  throw e
} finally {
  client.release()   // 用完必须还，否则池子被抽干
}
```

ORM 层的完整用法（TypeORM 实体映射、关联与 N+1、事务与迁移）见《PostgreSQL 操作篇》——与进阶篇共用同一套初始化数据。

## 配套代码

| 脚本 | 内容 | 覆盖小节 |
|------|------|----------|
| `code/sql/00-schema.sql` | 演示库建表与种子数据 | 全篇前置 |
| `code/sql/10-txn-isolation.sql` | 隔离级别查看、设置与双会话时序 | 隔离级别 |
| `code/sql/20-lock-skip-locked.sql` | 行锁家族、NOWAIT、SKIP LOCKED 队列、advisory lock | 行锁家族 / 任务队列 |
| `code/sql/30-subquery.sql` | EXISTS vs IN、NOT IN 的 NULL 坑、关联子查询、买了又买 | 子查询实战 |
| `code/sql/40-cte-window.sql` | 递归 CTE、两段式报表、DISTINCT ON、FILTER | 递归 CTE / 报表两段式 / 语法糖 |
| `code/sql/50-partition.sql` | 按月 RANGE 分区、自动路由、分区裁剪、DETACH 归档 | 分区表 |
| `code/sql/60-fulltext.sql` | tsvector 生成列、pg_trgm 模糊与相似度 | 全文检索与模糊搜索 |
| `code/sql/70-index-fail.sql` | 函数包裹失效、LIKE 前缀、统计信息、表膨胀、OR | 索引失效与调优 |
| `code/sql/80-stock-guard.sql` | 条件更新、FOR UPDATE、部分唯一索引幂等 | 库存扣减防超卖 |

运行方式见篇首「环境准备」：容器起好后，`10`~`80` 各脚本按小节需要用 `docker exec -i pg-demo psql -U postgres -d pg_demo -v ON_ERROR_STOP=1 -f - < "code/sql/xx-xxx.sql"` 执行。

若中文全文检索（`60-fulltext.sql`）受镜像 locale 限制，可改用本地 initdb（Windows 实测通过，ICU locale 让 pg_trgm 正确处理中文）：

```bash
initdb -D data -U postgres --encoding=UTF8 --locale-provider=icu --icu-locale=zh-Hans-CN -A trust
pg_ctl -D data -o "-p 5433" start
# 建库 pg_demo 后逐个脚本执行
```
