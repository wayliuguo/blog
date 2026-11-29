-- =====================================================================
-- 30-subquery.sql —— SQL 执行顺序与子查询实战
-- 运行：docker exec -i pg-demo psql -U postgres -d pg_demo -v ON_ERROR_STOP=0 -f - < 30-subquery.sql
-- =====================================================================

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

-- ② NOT IN 的 NULL 坑（PG 与 MySQL 通用）
SELECT * FROM users
WHERE id NOT IN (SELECT user_id FROM orders WHERE amount > 999);  -- 子查询无 NULL，结果正常
-- 若子查询可能返回 NULL（LEFT JOIN 之类），NOT IN 整体返回空集，
-- 用 NOT EXISTS 或 LEFT JOIN ... IS NULL 替代：
SELECT * FROM users u
WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.user_id = u.id AND o.amount > 999);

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
