-- =====================================================================
-- 40-cte-window.sql —— CTE 进阶：递归查询与报表
-- 运行：docker exec -i pg-demo psql -U postgres -d pg_demo -v ON_ERROR_STOP=1 -f - < 40-cte-window.sql
-- =====================================================================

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
