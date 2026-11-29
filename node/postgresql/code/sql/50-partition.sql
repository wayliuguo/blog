-- =====================================================================
-- 50-partition.sql —— 分区表：大表的物理切分
-- 运行：docker exec -i pg-demo psql -U postgres -d pg_demo -v ON_ERROR_STOP=1 -f - < 50-partition.sql
-- =====================================================================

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
