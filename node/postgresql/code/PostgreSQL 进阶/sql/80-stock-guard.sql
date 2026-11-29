-- =====================================================================
-- 80-stock-guard.sql —— 生产实战：库存扣减防超卖（PG 版）
-- 运行：docker exec -i pg-demo psql -U postgres -d pg_demo -v ON_ERROR_STOP=0 -f - < 80-stock-guard.sql
-- =====================================================================

-- 场景：商品 2（机械键盘）库存 120，并发下单扣减，不许扣成负数、同一订单不许重复

-- ① 条件更新（乐观方案，默认首选）：把"够不够"压进 WHERE，原子性由行锁保证
UPDATE products SET stock = stock - 1
WHERE id = 2 AND stock >= 1
RETURNING stock;      -- RETURNING 拿扣减后的最新库存，省一次回读
-- 预期：返回 119；并发请求里抢不到行锁的会排队，排队后重新评估 WHERE 条件，
-- 库存不足时 affected rows = 0 → 业务层返回"售罄"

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

INSERT INTO orders (user_id, product_id, qty, amount, status)
VALUES (1, 2, 1, 399.00, 'pending');
INSERT INTO orders (user_id, product_id, qty, amount, status)
VALUES (1, 2, 1, 399.00, 'pending');
-- 预期：第二条报 duplicate key value violates unique constraint "idx_orders_pending_uniq"

-- ④ 与 MySQL 版的对照总结
-- | 手段            | MySQL              | PostgreSQL                  |
-- | 条件更新        | 同样可行            | 同样可行 + RETURNING 省回读  |
-- | 悲观行锁        | FOR UPDATE         | FOR UPDATE / FOR NO KEY UPDATE |
-- | 幂等约束        | 完整唯一索引+状态列 | 部分唯一索引 WHERE status    |
-- | 抢任务/队列     | 常配 MQ            | SKIP LOCKED 原生够用         |
