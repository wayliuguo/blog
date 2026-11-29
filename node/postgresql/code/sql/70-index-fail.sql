-- =====================================================================
-- 70-index-fail.sql —— 索引失效与调优实战
-- 运行：docker exec -i pg-demo psql -U postgres -d pg_demo -v ON_ERROR_STOP=0 -f - < 70-index-fail.sql
-- =====================================================================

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

-- ⑤ OR 条件：优化器可能走 BitmapOr，也可能退化为 Seq Scan
EXPLAIN SELECT * FROM products WHERE id = 2 OR category = '音频';
-- 数据量小时全表扫反而更快，这是优化器的正确决策；
-- 大表上 OR 慢时改 UNION ALL 各自走索引：
EXPLAIN SELECT * FROM products WHERE id = 2
UNION
SELECT * FROM products WHERE category = '音频' AND id <> 2;

-- ⑥ 调优心法（与 MySQL 进阶通用，PG 特有两条）
-- 看计划：EXPLAIN (ANALYZE, BUFFERS) 比裸 EXPLAIN 多给真实耗时和缓存命中
EXPLAIN (ANALYZE, BUFFERS)
SELECT o.*, p.name FROM orders o JOIN products p ON p.id = o.product_id WHERE o.user_id = 1;
