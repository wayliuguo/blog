-- =====================================================================
-- 20-lock-skip-locked.sql —— 行锁家族与 SKIP LOCKED 任务队列
-- 运行：docker exec -i pg-demo psql -U postgres -d pg_demo -v ON_ERROR_STOP=0 -f - < 20-lock-skip-locked.sql
-- =====================================================================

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

-- ④ advisory lock：与行数据无关的应用级锁（定时任务防重入常用）
SELECT pg_try_advisory_lock(12345) AS got_lock;    -- true = 抢到；false = 被别的会话持有
SELECT pg_advisory_unlock(12345);                  -- 释放
-- 会话断开时自动释放，不需要显式 unlock，比基于表的锁轻量
