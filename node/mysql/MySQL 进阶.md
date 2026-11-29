# MySQL 进阶

## 环境准备：演示库与演示数据

> 全篇所有场景共用同一套演示库 `mysql_demo`（users / products / orders / order_items / balance_log 五张表，10 万用户 / 1000 商品 / 1 万订单 / 2 万明细）。SQL 文件在仓库 `node/mysql/code/sql/`，本机有没有 mysql 客户端，对应两条路：

### 方式一：本机装了 mysql 客户端

```bash
mysql --default-character-set=utf8mb4 -u root -p < sql/schema.sql           # 建库 + 建表（含索引设计）
mysql --default-character-set=utf8mb4 -u root -p mysql_demo < sql/seed.sql  # 造数：10 万用户 / 1000 商品 / 1 万订单 / 2 万明细
```

### 方式二：Docker（本机没装 mysql 客户端）

```bash
# 启动一个演示库（已建好容器的跳过这步）
docker run -d --name mysql-demo -p 3306:3306 -e MYSQL_ROOT_PASSWORD=root -e MYSQL_DATABASE=mysql_demo mysql:8.0

# 等首次初始化完成（约半分钟）：docker logs mysql-demo 看到 "ready for connections" 再继续；
# 太早连会报 PROTOCOL_CONNECTION_LOST——那是临时初始化服务器与正式服务器切换的间隙，不是配置错了

# SQL 文件在宿主机上，PowerShell 不支持 < 重定向，拷进容器再执行；
# --default-character-set=utf8mb4 不能省：不带时客户端按 latin1 导入，中文会变成「å•†å“_1」
docker cp sql/schema.sql mysql-demo:/tmp/schema.sql
docker cp sql/seed.sql mysql-demo:/tmp/seed.sql
docker exec mysql-demo sh -c "mysql -uroot -proot --default-character-set=utf8mb4 < /tmp/schema.sql"
docker exec mysql-demo sh -c "mysql -uroot -proot --default-character-set=utf8mb4 mysql_demo < /tmp/seed.sql"
```

造数是否成功，查一下量级即可：

```sql
SELECT COUNT(*) FROM users;   -- 预期 100000
```

> 后面每节不再重复交代数据来源，直接在这套数据上跑。文中的死锁案例、订单统计等小场景会临时补插几行演示数据，插的也是这五张表（或文中标注的临时表），不影响主库。

## 索引原理

索引的作用是**加快查询速度**，类似于书的目录。

### 聚簇索引 vs 非聚簇索引

```sql
-- 聚簇索引（InnoDB 主键索引）
-- 数据本身按主键顺序物理存储，一个表只能有一个
-- 主键就是聚簇索引

-- 非聚簇索引（普通索引）
-- 单独维护索引结构，叶子节点存主键值
-- 查询时先找索引，再回表查数据
CREATE INDEX idx_name ON users(username);
```

### EXPLAIN 分析慢查询

任何拿不准的 SQL，先 EXPLAIN 一下——不会实际执行，优化器把执行计划直接摆给你看（用例逐字来自配套清单，10 万行 users 数据可直接跑）：

> 摘自 `code/MySQL 进阶/sql/explain-cases.sql`（在 MySQL 客户端逐条执行）

```sql
-- ① 等值查询（唯一索引）：验证 email 唯一索引命中
--    预期：走 uq_email，type = const（唯一索引等值，最多一行）
EXPLAIN SELECT * FROM users WHERE email = 'user50000@example.com';
```

![image-20261127201740866](image-20261127201740866.png)

- **id**：查询序号。id 相同从上往下执行；id 越大越先执行（子查询、派生表先跑）。
- **select_type**：查询的类型。
  - SIMPLE：简单查询，没有子查询和 UNION
  - PRIMARY：最外层的查询
  - SUBQUERY：WHERE / SELECT 里的子查询
  - DERIVED：FROM 里的子查询（派生表）
  - UNION / UNION RESULT：UNION 的成员查询及其合并结果
- **table**：这一步访问的表名。
- **partitions**：命中哪个分区；表没分区就是 NULL，可忽略。
- **type**：访问类型，判断命中与否的**核心列**，常见枚举按性能从好到差：
  - system：表只有一行（系统表），几乎见不到
  - const：唯一索引等值命中，最多一行
  - eq_ref：JOIN 时被驱动表走唯一索引，一对一
  - ref：普通索引等值查找，可能命中多行
  - range：索引范围扫描（`>`、`BETWEEN`、`IN`、`'x%'` 右模糊）
  - index：扫整棵索引树，比 ALL 略好，本质仍是遍历
  - ALL：全表扫描，没命中
  - **性能排序：system > const > eq_ref > ref > range > index > ALL**，生产 SQL 至少要到 range
- **possible_keys**：优化器认为可能用上的索引。有值但 `key` 为 NULL，说明"能用但没选"——多半是区分度低、回表成本高，优化器放弃走索引。
- **key**：**实际用到的索引名**，命中与否的第一判据。NULL = 没走索引。
- **key_len**：实际使用的索引字节数。联合索引靠它判断用到第几列：`idx_user_created` 用满两列的 key_len 明显大于只用 `user_id` 的。
- **ref**：索引在和什么做比较，常量等值时显示 const，JOIN 时显示对端表的列。
- **rows**：预估扫描行数，越小越好；接近全表行数 = 没命中。
- **filtered**：条件过滤后剩余行的百分比，100% 表示 rows 全部满足。
- **Extra**：附加信息，常见枚举：
  - Using index：覆盖索引，不回表，最优
  - Using index condition：索引下推（ICP），先在索引层过滤再回表
  - Using where：服务层再过滤；和 ALL 同时出现就是"全表扫 + 逐行判断"
  - Using filesort：额外排序，考虑让 ORDER BY 也走索引
  - Using temporary：用了临时表（常见于 GROUP BY / DISTINCT），要优化

一句话判断：**`key` 有值，且 `type` 不是 `ALL` / `index`，就是命中了。**

### 联合索引最左前缀原则

配套库的订单表建了联合索引 `idx_user_created (user_id, created_at)`（建表语句见第 1 篇表设计）。最左前缀意味着：只有从最左列 `user_id` 开始的查询才用得上它。拿上面的判读标准，验证正反两例：

> 摘自 `code/MySQL 进阶/sql/explain-cases.sql`（在 MySQL 客户端逐条执行）

```sql
-- ③ 联合索引最左前缀【命中】：user_id 等值 + created_at 范围
--    预期：key = idx_user_created，type = range（等值+范围都能用上联合索引）
EXPLAIN SELECT * FROM orders WHERE user_id = 50000 AND created_at > '2024-01-01';

-- ④ 联合索引最左前缀【不命中】：跳过 user_id，只用 created_at
--    预期：key = NULL，type = ALL，rows 接近全表（全表扫描）
EXPLAIN SELECT * FROM orders WHERE created_at > '2024-01-01';
```

![image-20261127201859404](image-20261127201859404.png)

![image-20261127202019764](image-20261127202019764.png)

### EXPLAIN 跑起来的结果

`npm run explain` 批量跑 9 条典型用例，每条打印 `type / possible_keys / key / rows / filtered / Extra` 六列，console 输出如下：

```text
=== 等值查询：按 email 查找（唯一索引应命中） ===
SQL: SELECT * FROM users WHERE email = 'user50000@example.com'
┌─────────┬─────────┬───────────────┬────────────┬──────┬──────────┬───────┐
│ (index) │ type    │ possible_keys │ key        │ rows │ filtered │ Extra │
├─────────┼─────────┼───────────────┼────────────┼──────┼──────────┼───────┤
│ 0       │ 'const' │ 'uq_email'    │ 'uq_email' │ 1    │ 100      │ ''    │
└─────────┴─────────┴───────────────┴────────────┴──────┴──────────┴───────┘

=== 范围查询：主键 id 区间（应走 PRIMARY，type=range） ===
SQL: SELECT * FROM users WHERE id BETWEEN 1000 AND 2000
┌─────────┬─────────┬───────────────┬───────────┬──────┬──────────┬───────────────┐
│ (index) │ type    │ possible_keys │ key       │ rows │ filtered │ Extra         │
├─────────┼─────────┼───────────────┼───────────┼──────┼──────────┼───────────────┤
│ 0       │ 'range' │ 'PRIMARY'     │ 'PRIMARY' │ 1001 │ 100      │ 'Using where' │
└─────────┴─────────┴───────────────┴───────────┴──────┴──────────┴───────────────┘

=== 联合索引最左前缀【命中】：user_id 等值 + created_at 范围 ===
SQL: SELECT * FROM orders WHERE user_id = 50000 AND created_at > '2024-01-01'
┌─────────┬─────────┬────────────────────┬────────────────────┬──────┬──────────┬─────────────────────────┐
│ (index) │ type    │ possible_keys      │ key                │ rows │ filtered │ Extra                   │
├─────────┼─────────┼────────────────────┼────────────────────┼──────┼──────────┼─────────────────────────┤
│ 0       │ 'range' │ 'idx_user_created' │ 'idx_user_created' │ 1    │ 100      │ 'Using index condition' │
└─────────┴─────────┴────────────────────┴────────────────────┴──────┴──────────┴─────────────────────────┘

=== 联合索引最左前缀【不命中】：只用 created_at，跳过 user_id ===
SQL: SELECT * FROM orders WHERE created_at > '2024-01-01'
┌─────────┬───────┬───────────────┬─────┬──────┬──────────┬───────────────┐
│ (index) │ type  │ possible_keys │ key │ rows │ filtered │ Extra         │
├─────────┼───────┼───────────────┼─────┼──────┼──────────┼───────────────┤
│ 0       │ 'ALL' │ ''            │ ''  │ 9774 │ 33.33    │ 'Using where' │
└─────────┴───────┴───────────────┴─────┴──────┴──────────┴───────────────┘

=== 覆盖索引：只查联合索引包含的列，无需回表 ===
SQL: SELECT user_id, created_at FROM orders WHERE user_id = 50000
┌─────────┬───────┬────────────────────┬────────────────────┬──────┬──────────┬───────────────┐
│ (index) │ type  │ possible_keys      │ key                │ rows │ filtered │ Extra         │
├─────────┼───────┼────────────────────┼────────────────────┼──────┼──────────┼───────────────┤
│ 0       │ 'ref' │ 'idx_user_created' │ 'idx_user_created' │ 1    │ 100      │ 'Using index' │
└─────────┴───────┴────────────────────┴────────────────────┴──────┴──────────┴───────────────┘

=== SELECT * 破坏覆盖：同样条件但查全列，需回表 ===
SQL: SELECT * FROM orders WHERE user_id = 50000
┌─────────┬───────┬────────────────────┬────────────────────┬──────┬──────────┬───────┐
│ (index) │ type  │ possible_keys      │ key                │ rows │ filtered │ Extra │
├─────────┼───────┼────────────────────┼────────────────────┼──────┼──────────┼───────┤
│ 0       │ 'ref' │ 'idx_user_created' │ 'idx_user_created' │ 1    │ 100      │ ''    │
└─────────┴───────┴────────────────────┴────────────────────┴──────┴──────────┴───────┘

=== 函数作用在索引列：UPPER(email) 使 uq_email 失效 ===
SQL: SELECT * FROM users WHERE UPPER(email) = 'USER50000@EXAMPLE.COM'
┌─────────┬───────┬───────────────┬─────┬───────┬──────────┬───────────────┐
│ (index) │ type  │ possible_keys │ key │ rows  │ filtered │ Extra         │
├─────────┼───────┼───────────────┼─────┼───────┼──────────┼───────────────┤
│ 0       │ 'ALL' │ ''            │ ''  │ 99764 │ 100      │ 'Using where' │
└─────────┴───────┴───────────────┴─────┴───────┴──────────┴───────────────┘

=== 左模糊 like '%x'：前缀模糊使索引失效 ===
SQL: SELECT * FROM users WHERE email LIKE '%example.com'
┌─────────┬───────┬───────────────┬─────┬───────┬──────────┬───────────────┐
│ (index) │ type  │ possible_keys │ key │ rows  │ filtered │ Extra         │
├─────────┼───────┼───────────────┼─────┼───────┼──────────┼───────────────┤
│ 0       │ 'ALL' │ ''            │ ''  │ 99764 │ 11.11    │ 'Using where' │
└─────────┴───────┴───────────────┴─────┴───────┴──────────┴───────────────┘

=== 低区分度字段：status 无单列索引，全表扫描 ===
SQL: SELECT * FROM users WHERE status = 1
┌─────────┬───────┬───────────────┬─────┬───────┬──────────┬───────────────┐
│ (index) │ type  │ possible_keys │ key │ rows  │ filtered │ Extra         │
├─────────┼───────┼───────────────┼─────┼───────┼──────────┼───────────────┤
│ 0       │ 'ALL' │ ''            │ ''  │ 99764 │ 10       │ 'Using where' │
└─────────┴───────┴───────────────┴─────┴───────┴──────────┴───────────────┘
```

## MySQL 执行顺序

### SQL 语句的完整执行顺序

```sql
SELECT   DISTINCT  列名       -- 6. 选择需要的列，去重
  FROM  表名                  -- 1. 确定数据来源
  JOIN  其他表   ON 条件       -- 2. 关联其他表
 WHERE  条件                  -- 3. 过滤行
 GROUP BY  列名               -- 4. 分组
HAVING  分组条件              -- 5. 过滤分组
 ORDER BY  列名               -- 7. 排序
 LIMIT  数量 OFFSET 偏移       -- 8. 分页
```

**记忆口诀**：FROM → JOIN → WHERE → GROUP BY → HAVING → SELECT → DISTINCT → ORDER BY → LIMIT

### 生产场景：订单统计报表

#### 表结构

**users 表（用户）**

| id | username | email | created_at |
|:---|:---|:---|:---|
| `INT` 主键自增 | `VARCHAR(50)` 非空 | `VARCHAR(100)` 非空 | `DATETIME` 默认当前时间 |

**orders 表（订单）**

| id | user_id | amount | status | created_at |
|:---|:---|:---|:---|:---|
| `INT` 主键自增 | `INT` 非空→users.id | `DECIMAL(10,2)` 非空 | `VARCHAR(20)` 非空 | `DATETIME` 默认当前时间 |

#### 示例数据
```sql
INSERT INTO users (id, username, email) VALUES
  (1, '张三', 'zhangsan@example.com'),
  (2, '李四', 'lisi@example.com'),
  (3, '王五', 'wangwu@example.com');

INSERT INTO orders (user_id, amount, status, created_at) VALUES
  (1, 99.9, 1, '2024-01-15 10:00:00'),
  (1, 199.0, 1, '2024-02-20 14:30:00'),
  (1, 299.5, 1, '2024-03-10 09:15:00'),
  (2, 59.9, 1, '2024-01-25 16:00:00'),
  (2, 129.0, 1, '2024-02-18 11:00:00'),
  (3, 499.0, 1, '2024-03-05 08:00:00');
```

#### 查询语句
```sql
-- 需求：统计每个用户的订单总额，只显示总金额超过 100 的用户，按金额降序 Top 10
SELECT
    u.id,
    u.username,
    COUNT(o.id) AS order_count,
    SUM(o.amount) AS total_amount
FROM users u
LEFT JOIN orders o ON o.user_id = u.id
WHERE o.status = 1          -- 只统计已完成的订单
  AND o.created_at >= '2024-01-01'    -- 统计今年的数据
GROUP BY u.id, u.username                 -- 按用户分组
HAVING total_amount > 100             -- 过滤总金额 > 500 的用户
ORDER BY total_amount DESC            -- 降序排列
LIMIT 10;                             -- 取前 10 名
```

**执行顺序拆解**：
1. `FROM users u LEFT JOIN orders o` → 确定数据源，做关联
2. `WHERE o.status = 1 AND o.created_at >= '2024-01-01'` → 过滤行
3. `GROUP BY u.id, u.username` → 分组
4. `SELECT` 中的聚合函数 `COUNT(o.id)`、`SUM(o.amount)` → 逐组计算
5. `HAVING total_amount > 100` → 过滤分组（注意：HAVING 在 GROUP BY 之后，WHERE 在之前）
6. `ORDER BY total_amount DESC` → 排序
7. `LIMIT 10` → 截取前 10 条

> **WHERE 和 HAVING 的区别**：WHERE 在分组前过滤行，不能使用聚合函数；HAVING 在分组后过滤组，只能使用聚合函数或 GROUP BY 中的列。
>
> **为什么 HAVING 能用 SELECT 别名（如 `total_amount`）？** 这是 MySQL 对标准的扩展：聚合值在 GROUP BY 分组阶段已逐组算好，HAVING 引用别名只是把它解析回对应的聚合表达式。标准可移植写法是 `HAVING SUM(o.amount) > 500`（PostgreSQL 等严格数据库不允许用别名）。注意 **WHERE 不能用 SELECT 别名**——它真正先执行，MySQL 不做这个扩展。

### 生产场景：按月份统计销售额

#### 表结构
（复用上方 `orders` 表，无需额外建表）

#### 示例数据
```sql
INSERT INTO orders (user_id, amount, status, created_at) VALUES
  (1, 599.0, 1, '2024-01-05 10:00:00'),
  (2, 320.0, 1, '2024-01-15 14:30:00'),
  (3, 780.0, 1, '2024-02-10 09:00:00'),
  (1, 450.0, 1, '2024-02-20 11:00:00'),
  (2, 1200.0, 1, '2024-03-05 08:30:00'),
  (3, 650.0, 1, '2024-03-18 16:00:00');
```

#### 查询语句
```sql
-- 需求：按月统计 2026 年各月销售额，并计算环比增长
SELECT
    DATE_FORMAT(o.created_at, '%Y-%m') AS month,
    COUNT(DISTINCT o.id) AS order_count,
    SUM(o.amount) AS revenue,
    LAG(SUM(o.amount)) OVER (ORDER BY DATE_FORMAT(o.created_at, '%Y-%m')) AS prev_revenue,
    ROUND(
        (SUM(o.amount) - LAG(SUM(o.amount)) OVER (ORDER BY DATE_FORMAT(o.created_at, '%Y-%m')))
        / LAG(SUM(o.amount)) OVER (ORDER BY DATE_FORMAT(o.created_at, '%Y-%m')) * 100, 2
    ) AS growth_rate
FROM orders o
WHERE o.created_at >= '2026-01-01'
  AND o.created_at < '2027-01-01'
  AND o.status = 1
GROUP BY DATE_FORMAT(o.created_at, '%Y-%m')
ORDER BY month;
```

## 子查询实战

### EXISTS 与 IN

- EXISTS ：子查询做**存在性判断**，返回布尔值（true/false），不返回数据集
- IN：子查询返回一个结果集合，外层拿字段去匹配这个集合的值

```sql
-- 查询：找出所有下过订单的用户（使用 EXISTS）
-- 生产场景：运营需要给有消费记录的用户发优惠券
SELECT id, username, email
FROM users u
WHERE EXISTS (
    SELECT 1
    FROM orders o
    WHERE o.user_id = u.id
      AND o.status = 1
);

-- 与 IN 的对比
SELECT id, username, email
FROM users u
WHERE u.id IN (
    SELECT DISTINCT user_id // 注意这里的集合是user_id 才是两张表的id匹配
    FROM orders
    WHERE status = 1
);
```

### EXISTS vs IN 性能对比

| 场景 | 推荐 | 原因 |
|------|------|------|
| 外层表小，子查询结果集大 | `EXISTS` | 外层表逐行判断，子查询找到第一条就返回 |
| 外层表大，子查询结果集小 | `IN` | 子查询结果集缓存，外层表走索引匹配 |
| 关联子查询（子查询依赖外层列） | `EXISTS` | IN 无法处理关联子查询 |

### 关联子查询

```sql
-- 查询：每个用户的最新一笔订单
-- 生产场景：用户中心展示订单列表，每个用户只显示最近一单
SELECT u.username, o.id, o.amount, o.created_at
FROM orders o
JOIN users u ON u.id = o.user_id
WHERE o.created_at = (
    SELECT MAX(o2.created_at)
    FROM orders o2
    WHERE o2.user_id = o.user_id
);

-- 现代表达式写法（MySQL 8.0+）
SELECT u.username, o.id, o.amount, o.created_at
FROM (
    SELECT *,
        ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY created_at DESC) AS rn
    FROM orders
) o
JOIN users u ON u.id = o.user_id
WHERE o.rn = 1;
```

**窗口函数写法逐片段解析：**

| 片段 | 作用 |
|------|------|
| `ROW_NUMBER()` | 给每一行分配一个**连续且不重复**的序号：1、2、3……不管值是否相同，排名一定不同 |
| `OVER (...)` | 定义"窗口"——ROW_NUMBER 在哪个范围内计算，是窗口函数的固定语法 |
| `PARTITION BY user_id` | 把数据**按 user_id 切分成多个独立的小窗口**，每个用户的订单在各自窗口内独立编号，切到新用户时编号从 1 重新开始 |
| `ORDER BY created_at DESC` | 窗口内的**排序规则**。DESC 表示最新（时间最大）的排第 1 |
| `AS rn` | 给序号列起别名，外层才能用 `WHERE o.rn = 1` 过滤 |

### 生产案例：商品推荐

#### 表结构

**products 表（商品）**

| id | name | price |
|:---|:---|:---|
| `INT` 主键自增 | `VARCHAR(100)` 非空 | `DECIMAL(10,2)` 非空 |

**order_items 表（订单明细）**

| id | order_id | product_id | quantity | price |
|:---|:---|:---|:---|:---|
| `INT` 主键自增 | `INT` 非空→orders.id | `INT` 非空→products.id | `INT` 非空 默认1 | `DECIMAL(10,2)` 非空 |

#### 示例数据
```sql
INSERT INTO products (id, name, price) VALUES
  (1001, '无线蓝牙耳机', 199.0),
  (1002, '机械键盘', 399.0),
  (1003, 'USB-C 充电线', 29.9),
  (1004, '笔记本电脑支架', 89.0),
  (1005, '鼠标垫', 19.9);

INSERT INTO order_items (order_id, product_id, quantity, price) VALUES
  (1, 1001, 1, 199.0),   -- 张三买了耳机
  (1, 1003, 2, 29.9),    -- 也买了充电线
  (2, 1002, 1, 399.0),   -- 李四买了键盘
  (3, 1004, 1, 89.0),    -- 王五买了支架
  (3, 1005, 1, 19.9),    -- 也买了鼠标垫
  (4, 1001, 1, 199.0),   -- 张三又买了耳机
  (5, 1002, 1, 399.0);   -- 李四又买了键盘
```

#### 查询语句
```sql
-- 查询：购买了商品 1001（无线蓝牙耳机）的用户还买了什么
-- 生产场景：电商详情页"看了又看"推荐模块
SELECT DISTINCT p.name, COUNT(*) AS buy_count
FROM orders o
JOIN order_items oi ON oi.order_id = o.id
JOIN products p ON p.id = oi.product_id
WHERE o.user_id IN (
    -- 找到买过商品 1001 的用户
    SELECT DISTINCT o2.user_id
    FROM orders o2
    JOIN order_items oi2 ON oi2.order_id = o2.id
    WHERE oi2.product_id = 1001
)
AND oi.product_id != 1001           -- 排除商品 A 本身
GROUP BY p.id, p.name
ORDER BY buy_count DESC
LIMIT 10;
```

## 事务与锁

### ACID 特性

| 特性 | 说明 | 例子 |
|------|------|------|
| 原子性（Atomicity） | 要么全部成功，要么全部失败 | 转账：A 扣钱 + B 加钱，一起成功或一起失败 |
| 一致性（Consistency） | 操作前后数据都符合约束 | 转账后总金额不变 |
| 隔离性（Isolation） | 并发事务互不干扰 | 两个用户同时转账不会互相影响 |
| 持久性（Durability） | 提交后数据永久保存 | 系统崩溃后不丢失已提交的数据 |

原子性落到代码里长这样——配套脚本把「扣余额 → 建订单 → 写流水」三步放进同一个事务，任何一步失败整体回滚：

> 摘自 `code/MySQL 进阶/src/transaction.js`（运行：`npm run tx`）

```javascript
await conn.beginTransaction() // 1. 开启事务
// …
// 2. 扣余额
await conn.query('UPDATE users SET balance = balance - ? WHERE id = ?', [price, userId])
// 3. 创建订单
const [r] = await conn.query(
    'INSERT INTO orders (user_id, amount, status, created_at) VALUES (?, ?, 1, NOW())',
    [userId, price]
)
const orderId = r.insertId
// 4. 写流水（与扣款成对出现，账才平）
await conn.query('INSERT INTO balance_log (user_id, change_amount, type, created_at) VALUES (?, ?, ?, NOW())', [
    userId,
    -price,
    'pay'
])
// …
await conn.commit() // 5. 全部成功，提交
```

### 四种隔离级别

| 隔离级别 | 脏读 | 不可重复读 | 幻读 | 性能 |
|----------|------|-----------|------|------|
| 读未提交（Read Uncommitted） | 可能 | 可能 | 可能 | 最高 |
| 读已提交（Read Committed） | 不会 | 可能 | 可能 | ↓ |
| 可重复读（Repeatable Read） | 不会 | 不会 | 可能 | ↓ |
| 串行化（Serializable） | 不会 | 不会 | 不会 | 最低 |

**MySQL InnoDB 默认隔离级别：可重复读（Repeatable Read）**

### MVCC（Multi-Version Concurrency Control）

MVCC 是 InnoDB 实现隔离级别的核心机制：

- 每行数据有多个版本（Undo Log 版本链）
- 每个事务有一个 Read View（可见性视图）
- 事务只能看到创建时间早于自己的数据版本

**简单理解**：MVCC 让"读"不阻塞"写"，"写"不阻塞"读"。

### 锁类型详解

```sql
-- 行锁（Record Lock）：锁住索引记录
-- 在 WHERE 条件走索引时生效
SELECT * FROM users WHERE id = 1 FOR UPDATE;  -- 锁住 id=1 的行

-- 表锁：锁住整张表
-- 不走索引时，InnoDB 会锁住所有行（等价于表锁）
SELECT * FROM users WHERE username = 'user_50000' FOR UPDATE;  -- username 无索引 → 锁全表

-- 间隙锁（Gap Lock）：锁住索引记录之间的间隙，防止幻读
-- 只在可重复读（RR）级别生效
-- 锁住 id > 10 AND id < 20 的间隙，不允许插入 id=15 的记录
SELECT * FROM users WHERE id BETWEEN 10 AND 20 FOR UPDATE;

-- Next-Key Lock：行锁 + 间隙锁，InnoDB 默认的锁机制
-- 锁住 id=10 的行，以及 (5, 10] 的间隙
SELECT * FROM users WHERE id > 5 AND id <= 10 FOR UPDATE;
```

### 生产场景：库存扣减（行锁）

表结构和测试数据直接用篇首环境准备造好的 `products` 表（商品表，`stock` 是库存列；1000 个商品由 `seed.sql` 造好）。

#### 事务流程（FOR UPDATE 悲观锁）

```sql
-- 正确的库存扣减方式（加行锁防止超卖）
BEGIN;

-- 1. 先锁住商品行（for update 加排他行锁）
SELECT stock FROM products WHERE id = 1 FOR UPDATE;
-- 返回：stock = 100

-- 2. 检查库存是否充足
-- 业务逻辑校验

-- 3. 扣减库存
UPDATE products SET stock = stock - 1 WHERE id = 1;

-- 4. 插入订单记录（orders 的真实列：user_id / amount / status）
INSERT INTO orders (user_id, amount, status)
VALUES (1, 199.0, 1);

COMMIT;
```

JS 侧的逐字实现（重置库存 → 事务内锁行 → 扣减 → 提交释放）：

> 摘自 `code/MySQL 进阶/src/lock.js`（运行：`npm run lock`）

```javascript
await conn.beginTransaction()
// FOR UPDATE 对命中行加排他锁，期间他人无法修改也无法加锁
const [rows] = await conn.query('SELECT stock FROM products WHERE id = ? FOR UPDATE', [pid])
console.log('已对商品 ' + pid + ' 加行锁，当前库存 ' + rows[0].stock)
await conn.query('UPDATE products SET stock = stock - 1 WHERE id = ?', [pid])
await conn.commit() // 提交即释放锁
```

### 生产场景：死锁案例分析

#### 表结构

**users 表（用户，含余额）**

| id | username | balance |
|:---|:---|:---|
| `INT` 主键自增 | `VARCHAR(50)` 非空 | `DECIMAL(10,2)` 非空 默认0 |

#### 示例数据
```sql
INSERT INTO users (id, username, balance) VALUES
  (1, '张三', 1000.0),
  (2, '李四', 500.0);
```

**AB-BA 死锁**：

```sql
-- 事务 A
BEGIN;
UPDATE users SET balance = balance - 100 WHERE id = 1;  -- 锁住 id=1
UPDATE users SET balance = balance + 100 WHERE id = 2;  -- 等待锁 id=2
COMMIT;

-- 事务 B（同时执行）
BEGIN;
UPDATE users SET balance = balance - 100 WHERE id = 2;  -- 锁住 id=2
UPDATE users SET balance = balance + 100 WHERE id = 1;  -- 等待锁 id=1 → 死锁！
COMMIT;
```

**生产环境死锁排查**：

```sql
-- 查看当前正在执行的事务
SELECT * FROM INFORMATION_SCHEMA.INNODB_TRX\G

-- 查看锁等待
SELECT * FROM INFORMATION_SCHEMA.INNODB_LOCK_WAITS\G

-- 查看最近死锁记录（最有价值的信息）
SHOW ENGINE INNODB STATUS\G
-- 搜索 "LATEST DETECTED DEADLOCK" 段落
```

**死锁日志示例**（简化版）：

```
------------------------
LATEST DETECTED DEADLOCK
------------------------
*** (1) TRANSACTION:               -- 事务 A
TRANSACTION 12345, ACTIVE 1 sec
UPDATE users SET balance = ... WHERE id = 1  -- 持有 id=1 锁，等待 id=2

*** (2) TRANSACTION:               -- 事务 B
TRANSACTION 12346, ACTIVE 1 sec
UPDATE users SET balance = ... WHERE id = 2  -- 持有 id=2 锁，等待 id=1

*** WE ROLL BACK TRANSACTION (2)   -- InnoDB 自动回滚事务 B
```

**预防死锁的最佳实践**：
1. **所有事务按相同顺序访问资源**（如都按 id 从小到大更新）
2. 保持事务简短，减少锁的持有时间
3. 避免在事务中有用户交互（等待输入）
4. 使用 `SELECT ... FOR UPDATE NOWAIT` 避免等待（MySQL 8.0+）

## 快照读与当前读

InnoDB 的 MVCC 带来一个容易踩坑的区别：同样是 `SELECT`，读到的数据版本可能完全不同。理解它，是写对并发控制逻辑的前提。

```sql
-- 会话 A
BEGIN;
UPDATE accounts SET balance = balance - 100 WHERE id = 1;  -- 改了但没提交

-- 会话 B（RR 隔离级别）
SELECT balance FROM accounts WHERE id = 1;  -- 读到旧值 1000（快照读，不受 A 影响）
```

两类读的区别：

| 类型 | 语句 | 读取的版本 | 是否加锁 |
|------|------|-----------|----------|
| 快照读（Snapshot Read） | 普通 `SELECT` | 事务开始时的快照（MVCC 多版本） | 不加锁，读不阻塞写 |
| 当前读（Current Read） | `SELECT ... FOR UPDATE` / `UPDATE` / `DELETE` / `SELECT ... LOCK IN SHARE MODE` | 最新已提交版本 | 加锁，保证读到最新 |

```sql
-- 当前读：读到 A 已修改、但被行锁阻塞，等 A 提交后才能拿到最新值
SELECT balance FROM accounts WHERE id = 1 FOR UPDATE;  -- 当前读 + 排他锁
```

常见误区：

1. 以为"我刚 UPDATE 了，别人 SELECT 一定能看到"——普通 SELECT 是快照读，RR 下别的事务看不到你的未提交改动。
2. 以为"FOR UPDATE 只是加锁"——它同时把读升级成当前读，读到的是最新已提交数据，这是实现"防超卖"的基石。
3. 在 RR 下，同一事务内两次普通 SELECT 结果一致（可重复读），但 `UPDATE` 用的是当前读，可能基于别人改过的版本计算，要小心。

> 心智模型：SELECT 默认"看旧版本"，FOR UPDATE / UPDATE / DELETE 才"看最新版本并加锁"。写并发控制逻辑时，务必用当前读，别依赖快照读。

## 后端实战：库存/额度扣减防超卖

业务系统常给用户发"调用额度"（如每月 1000 次接口调用），或电商秒杀扣库存。核心问题只有一个：高并发下不能扣成负数。配套脚本用商品库存做实验（机制对额度扣减完全通用）。

反面做法：先 SELECT 再判断再 UPDATE（经典超卖）

```sql
-- 错误示范（对应 oversell.js 的「错误做法」实验）：两步之间别的请求插进来，会超卖
BEGIN;
SELECT stock FROM products WHERE id = 1;             -- 读到 100
-- 此时另一个请求也读到 100，两个都通过判断
UPDATE products SET stock = stock - 1 WHERE id = 1;  -- 两个都 -1，库存被扣穿
COMMIT;
```

正确做法：把"判断"下推到 UPDATE 的 WHERE，用 affectedRows 决定是否成功

```sql
-- 一条语句原子完成"判断 + 扣减"
UPDATE products SET stock = stock - 1 WHERE id = 1 AND stock >= 1;

-- 应用层检查受影响行数
-- affectedRows = 1 → 扣减成功
-- affectedRows = 0 → 库存不足，无需再查
```

两种做法在 200 并发下各跑一轮（初始库存 100）的逐字实现：

> 摘自 `code/MySQL 进阶/src/oversell.js`（运行：`npm run oversell`）——错误做法

```javascript
// 注意：这里 SELECT 和 UPDATE 之间没有任何原子保证
const rows = await query('SELECT stock FROM products WHERE id = ?', [pid])
if (rows[0].stock > 0) {
    await query('UPDATE products SET stock = stock - 1 WHERE id = ?', [pid])
    wrongSuccess++
}
```

> 摘自 `code/MySQL 进阶/src/oversell.js`（运行：`npm run oversell`）——正确做法

```javascript
// affectedRows=1 表示“确实有库存且成功扣了 1 件”，否则说明已售罄
const [r] = await pool.query('UPDATE products SET stock = stock - 1 WHERE id = ? AND stock >= 1', [pid])
if (r.affectedRows === 1) rightSuccess++
```

实测结果：错误做法成功次数超过 100、库存剩余不为 0（超卖）；正确做法恰好成功 100 次、库存剩余 0，数字自洽。

为什么对：UPDATE 是当前读 + 行锁，多个并发请求串行化执行，`stock >= 1` 在数据库内部原子判断，不会出现两个请求都通过。

乐观锁 vs 悲观锁的取舍：

| 方案 | 做法 | 优点 | 缺点 | 适用 |
|------|------|------|------|------|
| 原子 UPDATE（推荐） | `SET balance = balance - 1 WHERE ... AND balance >= 1` | 简单、无锁等待、天然防超卖 | 只能表达"够不够" | 额度/库存扣减 |
| 乐观锁 version | `UPDATE ... SET balance=..., version=version+1 WHERE version=?` | 无锁、适合多字段冲突 | 冲突要重试，高冲突下自旋多 | 偶发并发更新 |
| 悲观锁 FOR UPDATE | 先 `SELECT ... FOR UPDATE` 锁住行再 UPDATE | 逻辑直观、强一致 | 锁持有期间阻塞别人，易拖慢 | 扣减前需跨表校验 |

> 决策模型：纯"扣减且不能超"用原子 UPDATE 最省事；扣减前还要跨表校验、或要读后做复杂分支，才上 `FOR UPDATE` 悲观锁；version 乐观锁适合"偶尔冲突、冲突即重试"的多字段更新。

乐观锁的逐字实现（`version` 字段 + CAS + 冲突重试，FOR UPDATE 悲观锁的代码见上方库存扣减一节）：

> 摘自 `code/MySQL 进阶/src/lock.js`（运行：`npm run lock`）

```javascript
// 关键：WHERE 同时卡 stock>0 和 version 不变，保证“读到即写到”的原子性
const [r] = await pool.query(
    'UPDATE products SET stock = stock - 1, version = version + 1 WHERE id = ? AND version = ?',
    [pid, version]
)
if (r.affectedRows === 1) return { ok: true, attempt }
```

## 索引失效实战

### 生产场景 1：隐式类型转换

```sql
-- 假设 phone 字段是 VARCHAR 类型，有索引
CREATE INDEX idx_phone ON users(phone);

-- 索引失效：传入数字类型，MySQL 会隐式转换
SELECT * FROM users WHERE phone = 13800138000;  -- 索引失效！全表扫描

-- 正确写法：保持类型一致
SELECT * FROM users WHERE phone = '13800138000';  -- 走索引

-- 反过来也一样：字符串条件查数字列也会失效
SELECT * FROM orders WHERE amount = '99.9';  -- amount 是 DECIMAL → 索引失效
```

### 生产场景 2：函数包裹索引列

```sql
-- 索引失效：对索引列使用函数
SELECT * FROM users WHERE DATE(created_at) = '2024-01-01';  -- 不走索引

-- 正确写法：范围查询
SELECT * FROM users WHERE created_at >= '2024-01-01'
    AND created_at < '2024-01-02';  -- 走索引

-- 另一个常见例子：字符串函数
SELECT * FROM users WHERE LEFT(username, 1) = '张';  -- 不走索引

-- 正确写法：LIKE 后缀模糊（走索引）
SELECT * FROM users WHERE username LIKE '张%';  -- 走索引（前缀匹配）
```

### 生产场景 3：LIKE 前缀模糊

```sql
-- 索引失效：前缀模糊查询
SELECT * FROM users WHERE username LIKE '%张三%';  -- 不走索引，全表扫描
SELECT * FROM users WHERE username LIKE '%张三';    -- 不走索引，全表扫描

-- 走索引：后缀模糊（前缀匹配）
SELECT * FROM users WHERE username LIKE '张三%';    -- 走索引

-- 前缀模糊的替代方案
-- 方案 1：搜索引擎（ES）—— 全文搜索场景
-- 方案 2：MySQL 全文索引（FULLTEXT）
CREATE FULLTEXT INDEX ft_name ON users(username);
SELECT * FROM users WHERE MATCH(username) AGAINST('张三' IN BOOLEAN MODE);
```

### 生产场景 4：OR 条件

```sql
-- 索引失效：OR 条件中只要有一列没有索引，就不走索引
SELECT * FROM users WHERE username = '张三' OR age = 25;  -- age 无索引 → 全表扫描

-- 正确写法 1：UNION 替代 OR
SELECT * FROM users WHERE username = '张三'
UNION
SELECT * FROM users WHERE age = 25;

-- 正确写法 2：给 age 也加索引
CREATE INDEX idx_age ON users(age);
-- 现在 OR 查询可以走索引（index_merge 优化）
```

### 生产场景 5：不等条件导致索引失效

```sql
-- 不等于条件不走索引（优化器认为扫描全表更快）
SELECT * FROM users WHERE status != 'deleted';  -- 不走索引

-- NOT IN 同理
SELECT * FROM users WHERE id NOT IN (1, 2, 3);  -- 不走索引

-- 优化：如果大部分是 deleted，小部分不是，用等于代替
SELECT * FROM users WHERE status = 'active';  -- 反过来查，走索引
```

## 索引实战：10 个典型场景

把"什么时候该建什么索引"落到具体业务上。核心原则：**等值/范围高频查询列建索引；多列联合时，把区分度高、且最常用于过滤的列放最左。**

| # | 场景 | 建议索引 | 说明 |
|---|------|----------|------|
| 1 | 邮箱唯一登录 | `UNIQUE INDEX idx_email (email)` | 唯一索引顺带保证不重复 |
| 2 | 订单号精确查询 | `UNIQUE INDEX idx_order_no (order_no)` | 订单号天然唯一，走等值 |
| 3 | 用户订单列表 | `INDEX idx_user_created (user_id, created_at)` | 联合索引，先 user_id 再时间，支持"某用户的订单按时间排序" |
| 4 | 聊天记录分页 | `INDEX idx_conv_time (conversation_id, created_at)` | 按会话 + 时间翻页，用游标分页取代 OFFSET |
| 5 | 接口调用用量记录 | `INDEX idx_api_date (api_id, biz_date)` | 按接口 + 日期统计消耗 |
| 6 | 商品类目筛选+排序 | `INDEX idx_cat_price (category, price)` | 类目等值 + 价格排序 |
| 7 | 状态过滤（少数值） | 部分索引 `WHERE status='running'` | 只对热状态建索引，省空间（PG 更典型，MySQL 用前缀/联合替代） |
| 8 | 大小写无关邮箱查 | 表达式索引 `lower(email)` | 对函数结果建索引（PG），MySQL 用生成列 |
| 9 | 标签多值查询 | 数组 + GIN（PG）/ 关联表（MySQL） | MySQL 用关联表更稳 |
| 10 | 全文搜索 | FULLTEXT 或 ES | 前缀模糊 `%x` 走不了 B-Tree |

联合索引字段顺序怎么定（决策模型）：

1. **最左前缀**：把"几乎每次查询都会带"的列放最左（如 user_id）。
2. **区分度优先于范围**：等值条件列（user_id）放范围条件列（created_at）左边，因为范围列后面的索引列会失效。
3. **排序复用索引**：若结果要 `ORDER BY created_at`，把 created_at 放进联合索引末尾可避免 filesort。

```sql
-- 用户维度 + 时间维度的典型订单列表查询
CREATE INDEX idx_user_status_created ON orders (user_id, status, created_at);

SELECT * FROM orders
WHERE user_id = 1 AND status = 'paid'
ORDER BY created_at DESC
LIMIT 20;   -- 命中 (user_id, status) 等值，created_at 复用排序，几乎零 filesort
```

## 索引常见误区

| 误区 | 错误写法 | 为什么失效 | 正确做法 |
|------|----------|-----------|----------|
| 低区分度字段单独建索引 | `INDEX idx_status (status)`（status 只有几种值） | 优化器认为扫全表更快，索引几乎不被用 | 放进联合索引作左补充列，或用部分索引 |
| `SELECT *` 破坏覆盖索引 | `SELECT * ... WHERE username=?` | 索引只覆盖 (username,id)，要回表取其他列 | 只查需要的列，让 `Using index` 生效 |
| 隐式类型转换 | `WHERE phone = 13800138000`（phone 是 VARCHAR） | MySQL 把列转数字，等价于对列用函数 | 保持类型一致：`phone = '13800138000'` |
| 函数作用在索引列 | `WHERE DATE(created_at)='2024-01-01'` | 对列套函数，索引无法定位 | 改成范围：`created_at >= '2024-01-01' AND < '2024-01-02'` |
| 运算作用在索引列 | `WHERE amount * 1.1 > 100` | 列参与运算，索引失效 | 改成 `WHERE amount > 100 / 1.1` |
| 前缀模糊 `%x` | `WHERE username LIKE '%张'` | 左模糊无法利用 B-Tree 有序性 | 用后缀模糊 `LIKE '张%'`，或 FULLTEXT / ES |

> 关键结论：索引失效的底层原因只有一个——**索引列在 WHERE 里被"改造"了（函数、运算、类型转换、模糊前缀），导致无法按原有序走 B-Tree**。写查询时脑子里要过一遍："这个列是不是原样出现在条件里？"

## COUNT 查询优化

### COUNT(*) vs COUNT(1) vs COUNT(列)

```sql
-- COUNT(*)：统计行数，InnoDB 做了优化，性能最好
SELECT COUNT(*) FROM users;  -- 推荐

-- COUNT(1)：和 COUNT(*) 等价，没有性能差异
SELECT COUNT(1) FROM users;

-- COUNT(列)：统计该列非 NULL 的行数，且需要判断 NULL
SELECT COUNT(email) FROM users;  -- 如果 email 允许 NULL，结果可能不同
```

### 生产场景：大表 COUNT 优化

```sql
-- 问题：千万级表 COUNT 非常慢
SELECT COUNT(*) FROM orders;  -- 可能需要几秒钟

-- 优化方案 1：使用二级索引（InnoDB 二级索引比聚簇索引小，扫描更快）
-- 选择一个最小的非空索引列
SELECT COUNT(*) FROM orders USE INDEX (idx_created_at);

-- 优化方案 2：使用近似值（业务可以接受误差）
SHOW TABLE STATUS LIKE 'orders';  -- 返回 rows 列，InnoDB 的估算值

-- 优化方案 3：缓存计数（Redis 维护总行数）
-- 每次插入/删除时更新 Redis 中的计数
-- 适合对实时性要求不高的场景

-- 优化方案 4：分页场景用游标代替 COUNT
-- 不查总数，而是查 "是否有下一页"
SELECT EXISTS(SELECT 1 FROM orders WHERE id > 1000000);  -- 比 COUNT 快得多
```

## 查询优化实战

### 避免 SELECT *

```sql
-- 不推荐：查询所有列，可能用不到覆盖索引
SELECT * FROM users WHERE username = '张三';

-- 推荐：只查需要的列，可以使用覆盖索引
SELECT id, username FROM users WHERE username = '张三';
```

### 合理使用索引覆盖

当查询的列都在索引中时，不需要回表查询：

```sql
-- 如果 idx_name 索引包含 username 和 id
SELECT id, username FROM users WHERE username = '张三';
-- Extra 中会出现 "Using index"（覆盖索引）
```

### 分页优化

```sql
-- 传统分页：越往后越慢（OFFSET 越大，扫描越多）
SELECT * FROM users ORDER BY id LIMIT 10 OFFSET 100000;

-- 游标分页：利用索引，不管第几页都很快
SELECT * FROM users WHERE id > 100000 ORDER BY id LIMIT 10;
```

### 生产场景：慢查询排查实战

#### 表结构

**orders 表**（复用上方定义，追加索引）

| 索引名 | 列 | 说明 |
|:---|:---|:---|
| `idx_orders_created_at` | `created_at` | 加速范围查询 |

#### 示例数据
```sql
-- 插入一批数据模拟慢查询场景
INSERT INTO orders (user_id, amount, status, created_at)
SELECT
    FLOOR(RAND() * 1000) + 1,
    ROUND(RAND() * 1000, 2),
    1,
    DATE_ADD('2024-01-01', INTERVAL FLOOR(RAND() * 365) DAY)
FROM information_schema.tables AS t1
CROSS JOIN information_schema.tables AS t2
LIMIT 50000;  -- 插入 5 万行模拟数据
```

**完整排查流程**：发现慢查询 → 定位语句 → EXPLAIN 分析 → 优化 → 验证

```sql
-- 1. 开启慢查询日志
-- my.cnf 配置
slow_query_log = ON
slow_query_log_file = /var/log/mysql/slow.log
long_query_time = 1          -- 超过 1 秒的查询记录到慢查询日志
log_queries_not_using_indexes = ON  -- 没走索引的查询也记录

-- 2. 查看慢查询日志（生产常用 pt-query-digest 分析）
-- 用 MySQL 直接查看最近 5 条慢查询
SELECT * FROM mysql.slow_log ORDER BY start_time DESC LIMIT 5\G

-- 3. 发现一条慢查询
-- # Query_time: 3.2s  Lock_time: 0.1s  Rows_examined: 500000
-- SELECT * FROM orders WHERE DATE(created_at) = '2024-01-01';

-- 4. EXPLAIN 分析
EXPLAIN SELECT * FROM orders WHERE DATE(created_at) = '2024-01-01'\G
-- type: ALL（全表扫描！）
-- rows: 500000（扫描 50 万行）

-- 5. 优化：改为范围查询，走索引
EXPLAIN SELECT * FROM orders WHERE created_at >= '2024-01-01'
    AND created_at < '2024-01-02'\G
-- type: range（索引范围扫描）
-- rows: 1200（扫描 1200 行）
-- Extra: Using index condition（走了索引下推 ICP）

-- 6. 验证优化效果
-- 再次执行，查询时间从 3.2s 降到 0.02s
```

**慢查询排查清单**（生产环境 SOP）：

```
□ 开启慢查询日志（生产始终开启，long_query_time 设 1-2 秒）
□ 定期用 pt-query-digest 或 MySQL 官方工具分析慢查询
□ 重点关注：全表扫描（type=ALL）、大排序（Using filesort）、
  临时表（Using temporary）
□ 每个慢查询都要：EXPLAIN → 确认是否走索引 → 优化 SQL 或加索引
□ 优化后验证：rows 是否明显减少，Extra 是否更优
```

## 运维常识：知道有这回事

以下内容属于 DBA/运维的深水区，全栈工程师做到「概念清楚、真遇到再查」即可，不必深钻。

### 主从复制与读写分离

**一句话原理**：主库把变更写入 Binlog（二进制日志），从库拉取后重放（Relay Log → SQL 线程），从而保持一致；应用侧把写请求走主库、读请求走从库，就是读写分离。

```
写入 ──→ 主库(Binlog) ──dump 线程──→ 从库(Relay Log ──SQL 线程重放──→ 只读服务)
```

要点：
- Binlog 格式生产推荐 `ROW`（最精确，主从完全一致），代价是日志量大
- **什么时候轮到你**：单库读压力撑不住了（QPS 明显受限于读）才上读写分离；而且应用层要面对「主从延迟」——写入主库后立刻读从库可能读到旧数据，延迟敏感的读必须强制走主库
- 排查延迟：从库 `SHOW SLAVE STATUS\G` 看 `Seconds_Behind_Master`；常见原因是主库大事务（如一次 DELETE 百万行）拖慢重放

### 备份与恢复

| 方案 | 说明 | 适用 |
| --- | --- | --- |
| `mysqldump` | 逻辑备份，导出 SQL | 小库（< 50GB）、迁移，一条命令搞定 |
| XtraBackup | 物理备份，文件级复制 | 大库生产环境 |
| Binlog | 增量，按需回放 | 时间点恢复（PITR） |

- 最小可用动作：`mysqldump -u root -p --single-transaction dbname > backup.sql`，恢复时 `mysql dbname < backup.sql`
- **时间点恢复（PITR）**：先恢复最近全量备份，再用 `mysqlbinlog --stop-datetime="误操作前一刻"` 回放 Binlog——这是「误删表还能救回来」的关键，前提是 Binlog 在备份机上留着
- 检查清单（精简版）：全量每周至少 1 次 / Binlog 保留 7 天以上 / **备份必须异地存放** / **每周做一次恢复测试**——没验证过的备份等于没有备份

## 在 Node 里怎么用（速览）

> 示意片段（无配套脚本）

```js
// 示意片段：本篇的生产场景在 Node 侧的落地写法
import mysql from 'mysql2/promise'

// 库存扣减防超卖：条件更新，看 affectedRows 判断成败
const [r] = await pool.query('UPDATE products SET stock = stock - 1 WHERE id = ? AND stock >= 1', [2])
if (r.affectedRows === 0) throw new Error('售罄')

// 悲观锁：同一连接上 FOR UPDATE → 业务判断 → UPDATE → COMMIT
const conn = await pool.getConnection()
try {
  await conn.beginTransaction()
  const [[row]] = await conn.query('SELECT stock FROM products WHERE id = ? FOR UPDATE', [2])
  if (row.stock < 1) throw new Error('售罄')
  await conn.query('UPDATE products SET stock = stock - 1 WHERE id = ?', [2])
  await conn.commit()
} catch (e) { await conn.rollback(); throw e } finally { conn.release() }
```

ORM 版（TypeORM 的实体锁与事务写法）见《MySQL 操作篇》的事务一节。

## 配套代码

本篇的可运行示例在仓库 `node/mysql/code/MySQL 进阶`（演示库与造数 SQL 统一在 `code/sql/`，见篇首环境准备；mysql2 原生 CRUD / JOIN 脚本与 TypeORM 全解见《MySQL 操作篇》）。

| 脚本 | npm script | 对应小节 |
| --- | --- | --- |
| `code/sql/schema.sql` | `mysql -u root -p < sql/schema.sql` | 环境准备（建库建表与索引设计） |
| `code/sql/seed.sql` | `mysql -u root -p mysql_demo < sql/seed.sql` | 环境准备（10 万行测试数据） |
| `code/MySQL 进阶/sql/explain-cases.sql` | 在 MySQL 客户端逐条执行 | 索引原理：联合索引最左前缀 / EXPLAIN 分析慢查询 |
| `code/MySQL 进阶/src/index.js` | `npm run index` | 索引原理（无索引 vs 有索引 10 万行实测） |
| `code/MySQL 进阶/src/explain.js` | `npm run explain` | 索引原理：EXPLAIN 六列读法（9 条用例自动打印） |
| `code/MySQL 进阶/src/transaction.js` | `npm run tx` | 事务与锁：ACID 原子性 |
| `code/MySQL 进阶/src/lock.js` | `npm run lock` | 事务与锁：库存扣减（FOR UPDATE）/ 乐观锁 vs 悲观锁 |
| `code/MySQL 进阶/src/oversell.js` | `npm run oversell` | 后端实战：库存/额度扣减防超卖（200 并发对照实验） |

运行方式见 `MySQL 进阶/README.md`。

---
