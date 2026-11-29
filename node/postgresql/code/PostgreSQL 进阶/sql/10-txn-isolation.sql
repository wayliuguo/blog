-- =====================================================================
-- 10-txn-isolation.sql —— 事务与隔离级别
-- 运行：docker exec -i pg-demo psql -U postgres -d pg_demo -v ON_ERROR_STOP=0 -f - < 10-txn-isolation.sql
-- 注意：并发行为需要两个会话配合演示，脚本内为单会话可跑部分；
--       双会话时序写在注释里，建议开两个终端各起一个 psql 对照执行。
-- =====================================================================

-- ① 查看默认隔离级别：PG 默认 READ COMMITTED（MySQL 默认 REPEATABLE READ）
SHOW default_transaction_isolation;

-- ② 显式指定隔离级别
BEGIN;
SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
SELECT txid_current() AS tx_id;   -- PG 的 MVCC 用 xmin/xmax 版本号，每事务一个 txid
COMMIT;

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
--
--    结论：业务里如果依赖"先读后判断再写"的原子性，READ COMMITTED 不够，
--    要么显式升级隔离级别，要么用 FOR UPDATE（见 20-lock 脚本）。

-- ④ REPEATABLE READ：事务开始后快照固定，写冲突直接报错（不是等）
--    双会话时序：A 先 BEGIN + SELECT，B 改同一行并提交，A 再 UPDATE 同一行：
--    ERROR: could not serialize access due to concurrent update
BEGIN;
SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
SELECT stock FROM products WHERE id = 2;   -- 记住快照
-- （另一会话：UPDATE products SET stock = stock - 1 WHERE id = 2; COMMIT;）
UPDATE products SET stock = stock + 1 WHERE id = 2;   -- 此处会报并发更新错误
ROLLBACK;

-- ⑤ SERIALIZABLE：SSI（可串行化快照隔离），PG 的真正可串行化
--    MySQL 的 RR 靠 MVCC + 间隙锁"逼近"可串行化；PG 的 SERIALIZABLE 用 SSI
--    在提交时检测读写依赖环（危险结构），不加读锁、误报率低。
BEGIN;
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
SELECT SUM(amount) FROM orders WHERE user_id = 1;
ROLLBACK;
