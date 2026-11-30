# MySQL 进阶

## 环境准备

### Docker 启动 MySQL 8.0

```bash
# 启动演示库（已建好容器的跳过这步）
docker run -d --name mysql-demo -p 3306:3306 -e MYSQL_ROOT_PASSWORD=root -e MYSQL_DATABASE=mysql_demo mysql:8.0

# 进入交互客户端
# --default-character-set=utf8mb4 不能省：不带时客户端按 latin1 连接，中文会变成「å•†å“_1」）
docker exec -it mysql-demo mysql -uroot -proot --default-character-set=utf8mb4
```

### 建库建表

```sql
-- 建库：统一用 utf8mb4，避免中文/emoji 乱码（utf8 只是 3 字节，存不了 emoji）
CREATE DATABASE IF NOT EXISTS mysql_demo DEFAULT CHARSET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE mysql_demo;

-- 用户表：登录、余额、账户状态
-- phone / age 两列是给「索引失效实战」做隐式类型转换、OR 条件演示的
CREATE TABLE users (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  email       VARCHAR(191)    NOT NULL,                 -- 登录账号
  username    VARCHAR(64)     NOT NULL,
  phone       VARCHAR(20)     DEFAULT NULL,             -- 手机号：故意用 VARCHAR 存，隐式类型转换的反面教材
  age         INT             DEFAULT NULL,             -- 年龄：OR 条件里无索引一方的演示列
  status      TINYINT         NOT NULL DEFAULT 1,        -- 1=正常 2=冻结 3=注销（低区分度，故意不建单列索引）
  balance     DECIMAL(10,2)   NOT NULL DEFAULT 0.00,    -- 账户余额
  version     INT             NOT NULL DEFAULT 1,        -- 乐观锁版本号
  created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  -- 为什么建唯一索引：email 是登录查询的高频等值条件，且必须全局唯一
  UNIQUE KEY uq_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户表';

-- 商品表：库存是防超卖的关键字段
CREATE TABLE products (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name        VARCHAR(128)    NOT NULL,
  price       DECIMAL(10,2)   NOT NULL DEFAULT 0.00,
  stock       INT             NOT NULL DEFAULT 0,        -- 库存
  version     INT             NOT NULL DEFAULT 1,        -- 乐观锁版本号
  created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
  -- 为什么“不”给 stock 建单列索引：stock 区分度低（大量商品库存接近），
  -- 且更新极频繁，单列索引几乎用不上还会拖慢写入。这是“低区分度字段不建索引”的反面教材。
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='商品表';

-- 订单表：核心业务表
CREATE TABLE orders (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     BIGINT UNSIGNED NOT NULL,                 -- 下单用户
  amount      DECIMAL(10,2)   NOT NULL DEFAULT 0.00,    -- 订单金额
  status      TINYINT         NOT NULL DEFAULT 1,
  created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  -- 为什么建联合索引 (user_id, created_at)：
  -- “某用户的历史订单”几乎总是“按 user_id 等值 + 按 created_at 排序/范围”，
  -- 联合索引能一次性命中等值并避免额外排序，还能覆盖只查这两列的查询。
  KEY idx_user_created (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='订单表';

-- 订单明细表：一笔订单包含多个商品
CREATE TABLE order_items (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id    BIGINT UNSIGNED NOT NULL,
  product_id  BIGINT UNSIGNED NOT NULL,
  quantity    INT             NOT NULL DEFAULT 1,
  price       DECIMAL(10,2)   NOT NULL DEFAULT 0.00,
  created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_order (order_id),      -- 按订单查明细
  KEY idx_product (product_id)   -- 按商品查被买记录
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='订单明细表';

-- 余额流水表：事务演示里记录每一笔扣款/充值，便于核对账目
CREATE TABLE balance_log (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id       BIGINT UNSIGNED NOT NULL,
  change_amount DECIMAL(10,2)   NOT NULL,                -- 正=充值 负=消费
  type          VARCHAR(16)     NOT NULL,               -- pay=消费 recharge=充值
  created_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='余额流水表';

-- 账户表：「快照读与当前读」一节的演示表
CREATE TABLE accounts (
  id       INT           NOT NULL,
  balance  DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='快照读/当前读演示表';
```

### 插入演示数据

```sql
-- 用户 5 人：张三/李四/王五 是「有订单三人组」；
-- 赵六（status=2 冻结）与钱七（零余额、无订单）用来演示 EXISTS / IN 的过滤效果
INSERT INTO users (id, username, email, phone, age, status, balance, created_at) VALUES
  (1, '张三', 'zhangsan@example.com', '13800138000', 28, 1, 1000.00, '2024-01-01 09:00:00'),
  (2, '李四', 'lisi@example.com',     '13912345678', 25, 1,  500.00, '2024-01-01 09:00:00'),
  (3, '王五', 'wangwu@example.com',   '13787654321', 32, 1,  300.00, '2024-01-01 09:00:00'),
  (4, '赵六', 'zhaoliu@example.com',  '13611112222', 41, 2,  200.00, '2024-01-01 09:00:00'),
  (5, '钱七', 'qianqi@example.com',   '13533334444', 19, 1,    0.00, '2024-01-01 09:00:00');

-- 商品 5 件：商品 1 的 stock=100 是「库存扣减 / 防超卖」两节的实验基数
INSERT INTO products (id, name, price, stock) VALUES
  (1, '无线蓝牙耳机',   199.00, 100),
  (2, '机械键盘',       399.00,  50),
  (3, 'USB-C 充电线',    29.90, 200),
  (4, '笔记本电脑支架',  89.00,  80),
  (5, '鼠标垫',          19.90, 150);

-- 订单 12 笔（status=1 已完成）：前 6 笔给「SQL 执行顺序」报表，后 6 笔补齐 1/2/3 月给「按月统计」
INSERT INTO orders (user_id, amount, status, created_at) VALUES
  (1,   99.90, 1, '2024-01-15 10:00:00'),  -- id=1  张三
  (1,  199.00, 1, '2024-02-20 14:30:00'),  -- id=2  张三
  (1,  299.50, 1, '2024-03-10 09:15:00'),  -- id=3  张三
  (2,   59.90, 1, '2024-01-25 16:00:00'),  -- id=4  李四
  (2,  129.00, 1, '2024-02-18 11:00:00'),  -- id=5  李四
  (3,  499.00, 1, '2024-03-05 08:00:00'),  -- id=6  王五
  (1,  599.00, 1, '2024-01-05 10:00:00'),  -- id=7  张三
  (2,  320.00, 1, '2024-01-15 14:30:00'),  -- id=8  李四
  (3,  780.00, 1, '2024-02-10 09:00:00'),  -- id=9  王五
  (1,  450.00, 1, '2024-02-20 11:00:00'),  -- id=10 张三
  (2, 1200.00, 1, '2024-03-05 08:30:00'),  -- id=11 李四
  (3,  650.00, 1, '2024-03-18 16:00:00');  -- id=12 王五

-- 订单明细 7 行：「商品推荐」一节——张三（订单 1）和李四（订单 4）都买过耳机，
-- 张三还买了充电线/键盘/支架/鼠标垫（订单 1~3），李四又买了键盘（订单 5）
INSERT INTO order_items (order_id, product_id, quantity, price) VALUES
  (1, 1, 1, 199.00),
  (1, 3, 2,  29.90),
  (2, 2, 1, 399.00),
  (3, 4, 1,  89.00),
  (3, 5, 1,  19.90),
  (4, 1, 1, 199.00),
  (5, 2, 1, 399.00);

-- 余额流水 4 笔：与初始余额一一对应，账目有出处
INSERT INTO balance_log (user_id, change_amount, type, created_at) VALUES
  (1, 1000.00, 'recharge', '2024-01-01 09:00:00'),
  (2,  500.00, 'recharge', '2024-01-01 09:00:00'),
  (3,  300.00, 'recharge', '2024-01-01 09:00:00'),
  (4,  200.00, 'recharge', '2024-01-01 09:00:00');

-- 快照读演示账户：balance=1000，与「快照读与当前读」一节的示例对齐
INSERT INTO accounts (id, balance) VALUES (1, 1000.00);
```

### 校验

```sql
SELECT 'users'       AS tbl, COUNT(*) AS cnt FROM users
UNION ALL SELECT 'products',    COUNT(*) FROM products
UNION ALL SELECT 'orders',      COUNT(*) FROM orders
UNION ALL SELECT 'order_items', COUNT(*) FROM order_items
UNION ALL SELECT 'balance_log', COUNT(*) FROM balance_log
UNION ALL SELECT 'accounts',    COUNT(*) FROM accounts;
-- 预期：5 / 5 / 12 / 7 / 4 / 1

SELECT stock FROM products WHERE id = 1;   -- 预期 100（防超卖实验基数）
SELECT balance FROM users WHERE id = 1;    -- 预期 1000.00（死锁/事务实验基数）
```

### 场景与数据对照

下文每节不再重复 INSERT，直接在这套数据上验证。

| 下文场景 | 用到的数据 |
| --- | --- |
| EXPLAIN 十条用例 | users / orders 全部 |
| SQL 执行顺序：订单统计报表 | orders 前 6 笔（id 1~6） |
| 按月统计销售额 | orders 全部 12 笔 |
| EXISTS / IN、关联子查询 | users 5 人（赵六、钱七无订单）+ orders 12 笔 |
| 商品推荐 | order_items 7 行 + products 5 件 |
| 库存扣减 / 防超卖 | products id=1（stock=100） |
| 死锁 AB-BA | users id=1 张三（余额 1000）/ id=2 李四（余额 500） |
| MVCC：快照读与当前读 | accounts id=1（balance=1000） |
| 索引失效实战 | users 的 phone / age / username 列 |
| 慢查询排查 | orders 的 12 笔订单（时间索引 idx_created_at 在该节现建） |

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

任何拿不准的 SQL，先 EXPLAIN 一下——不会实际执行，优化器把执行计划直接摆给你看（用例逐字来自配套清单，环境准备的演示数据可直接跑）：

```sql
--    预期：走 uq_email，type = const（唯一索引等值，最多一行）
EXPLAIN SELECT * FROM users WHERE email = 'zhangsan@example.com';
```

![image-20261130110618411](image-20261130110618411.png)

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

```sql
-- ③ 联合索引最左前缀【命中】：user_id 等值 + created_at 范围
--    预期：key = idx_user_created，type = range（等值+范围都能用上联合索引）
EXPLAIN SELECT * FROM orders WHERE user_id = 1 AND created_at > '2024-01-01';
```

![image-20261130110731494](image-20261130110731494.png)

```sql
-- ④ 联合索引最左前缀【不命中】：跳过 user_id，只用 created_at
--    预期：key = NULL，type = ALL，rows = 12（全表扫描——idx_user_created 缺了最左列就用不上）
EXPLAIN SELECT * FROM orders WHERE created_at > '2024-01-01';
```

![image-20261130110813236](image-20261130110813236.png)

### EXPLAIN 跑起来的结果

`npm run explain` 批量跑 10 条典型用例，每条打印 `type / possible_keys / key / rows / filtered / Extra` 六列，console 输出如下（演示库：users 5 行 / orders 12 行）：

```text
=== 等值查询：按 email 查找（唯一索引应命中） ===
SQL: SELECT * FROM users WHERE email = 'zhangsan@example.com'
┌─────────┬─────────┬───────────────┬────────────┬──────┬──────────┬───────┐
│ (index) │ type    │ possible_keys │ key        │ rows │ filtered │ Extra │
├─────────┼─────────┼───────────────┼────────────┼──────┼──────────┼───────┤
│ 0       │ 'const' │ 'uq_email'    │ 'uq_email' │ 1    │ 100      │ ''    │
└─────────┴─────────┴───────────────┴────────────┴──────┴──────────┴───────┘

=== 范围查询：主键 id 区间（应走 PRIMARY，type=range） ===
SQL: SELECT * FROM users WHERE id BETWEEN 1 AND 3
┌─────────┬─────────┬───────────────┬───────────┬──────┬──────────┬───────────────┐
│ (index) │ type    │ possible_keys │ key       │ rows │ filtered │ Extra         │
├─────────┼─────────┼───────────────┼───────────┼──────┼──────────┼───────────────┤
│ 0       │ 'range' │ 'PRIMARY'     │ 'PRIMARY' │ 3    │ 100      │ 'Using where' │
└─────────┴─────────┴───────────────┴───────────┴──────┴──────────┴───────────────┘

=== 联合索引最左前缀【命中】：user_id 等值 + created_at 范围 ===
SQL: SELECT * FROM orders WHERE user_id = 1 AND created_at > '2024-01-01'
┌─────────┬─────────┬────────────────────┬────────────────────┬──────┬──────────┬─────────────────────────┐
│ (index) │ type    │ possible_keys      │ key                │ rows │ filtered │ Extra                   │
├─────────┼─────────┼────────────────────┼────────────────────┼──────┼──────────┼─────────────────────────┤
│ 0       │ 'range' │ 'idx_user_created' │ 'idx_user_created' │ 5    │ 100      │ 'Using index condition' │
└─────────┴─────────┴────────────────────┴────────────────────┴──────┴──────────┴─────────────────────────┘

=== 联合索引最左前缀【不命中】：只用 created_at，跳过 user_id ===
SQL: SELECT * FROM orders WHERE created_at > '2024-01-01'
┌─────────┬───────┬───────────────┬─────┬──────┬──────────┬───────────────┐
│ (index) │ type  │ possible_keys │ key │ rows │ filtered │ Extra         │
├─────────┼───────┼───────────────┼─────┼──────┼──────────┼───────────────┤
│ 0       │ 'ALL' │ ''            │ ''  │ 12   │ 33.33    │ 'Using where' │
└─────────┴───────┴───────────────┴─────┴──────┴──────────┴───────────────┘

=== 覆盖索引：只查联合索引包含的列，无需回表 ===
SQL: SELECT user_id, created_at FROM orders WHERE user_id = 1
┌─────────┬───────┬────────────────────┬────────────────────┬──────┬──────────┬───────────────┐
│ (index) │ type  │ possible_keys      │ key                │ rows │ filtered │ Extra         │
├─────────┼───────┼────────────────────┼────────────────────┼──────┼──────────┼───────────────┤
│ 0       │ 'ref' │ 'idx_user_created' │ 'idx_user_created' │ 5    │ 100      │ 'Using index' │
└─────────┴───────┴────────────────────┴────────────────────┴──────┴──────────┴───────────────┘

=== SELECT * 破坏覆盖：同样条件但查全列，需回表 ===
SQL: SELECT * FROM orders WHERE user_id = 1
┌─────────┬───────┬────────────────────┬────────────────────┬──────┬──────────┬───────┐
│ (index) │ type  │ possible_keys      │ key                │ rows │ filtered │ Extra │
├─────────┼───────┼────────────────────┼────────────────────┼──────┼──────────┼───────┤
│ 0       │ 'ref' │ 'idx_user_created' │ 'idx_user_created' │ 5    │ 100      │ ''    │
└─────────┴───────┴────────────────────┴────────────────────┴──────┴──────────┴───────┘

=== 函数作用在索引列：UPPER(email) 使 uq_email 失效 ===
SQL: SELECT * FROM users WHERE UPPER(email) = 'ZHANGSAN@EXAMPLE.COM'
┌─────────┬───────┬───────────────┬─────┬──────┬──────────┬───────────────┐
│ (index) │ type  │ possible_keys │ key │ rows │ filtered │ Extra         │
├─────────┼───────┼───────────────┼─────┼──────┼──────────┼───────────────┤
│ 0       │ 'ALL' │ ''            │ ''  │ 5    │ 100      │ 'Using where' │
└─────────┴───────┴───────────────┴─────┴──────┴──────────┴───────────────┘

=== 左模糊 like '%x'：前缀模糊使索引失效 ===
SQL: SELECT * FROM users WHERE email LIKE '%example.com'
┌─────────┬───────┬───────────────┬─────┬──────┬──────────┬───────────────┐
│ (index) │ type  │ possible_keys │ key │ rows │ filtered │ Extra         │
├─────────┼───────┼───────────────┼─────┼──────┼──────────┼───────────────┤
│ 0       │ 'ALL' │ ''            │ ''  │ 5    │ 20       │ 'Using where' │
└─────────┴───────┴───────────────┴─────┴──────┴──────────┴───────────────┘

=== 右模糊 like 'x%'：前缀匹配可走索引（范围扫描） ===
SQL: SELECT * FROM users WHERE email LIKE 'zhang%'
┌─────────┬─────────┬───────────────┬────────────┬──────┬──────────┬─────────────────────────┐
│ (index) │ type    │ possible_keys │ key        │ rows │ filtered │ Extra                   │
├─────────┼─────────┼───────────────┼────────────┼──────┼──────────┼─────────────────────────┤
│ 0       │ 'range' │ 'uq_email'    │ 'uq_email' │ 1    │ 100      │ 'Using index condition' │
└─────────┴─────────┴───────────────┴────────────┴──────┴──────────┴─────────────────────────┘

=== 低区分度字段：status 无单列索引，全表扫描 ===
SQL: SELECT * FROM users WHERE status = 1
┌─────────┬───────┬───────────────┬─────┬──────┬──────────┬───────────────┐
│ (index) │ type  │ possible_keys │ key │ rows │ filtered │ Extra         │
├─────────┼───────┼───────────────┼─────┼──────┼──────────┼───────────────┤
│ 0       │ 'ALL' │ ''            │ ''  │ 5    │ 20       │ 'Using where' │
└─────────┴───────┴───────────────┴─────┴──────┴──────────┴───────────────┘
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

- **记忆口诀**：FROM → JOIN → WHERE → GROUP BY → HAVING → SELECT → DISTINCT → ORDER BY → LIMIT

- 示例：

  ```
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
  HAVING total_amount > 100             -- 过滤总金额 > 100 的用户
  ORDER BY total_amount DESC            -- 降序排列
  LIMIT 10;                             -- 取前 10 名
  ```

- **WHERE 和 HAVING 的区别**：

  - WHERE 在分组前过滤行，不能使用聚合函数；
  - HAVING 在分组后过滤组，只能使用聚合函数或 GROUP BY 中的列。

- **为什么 HAVING 能用 SELECT 别名（如 `total_amount`）？**： 这是 MySQL 对标准的扩展：聚合值在 GROUP BY 分组阶段已逐组算好，HAVING 引用别名只是把它解析回对应的聚合表达式。标准可移植写法是 `HAVING SUM(o.amount) > 100`（PostgreSQL 等严格数据库不允许用别名）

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
HAVING total_amount > 100             -- 过滤总金额 > 100 的用户
ORDER BY total_amount DESC            -- 降序排列
LIMIT 10;                             -- 取前 10 名
```

**在这套数据上的预期结果**（12 笔订单都在 2024 年，三人全部入选）：

```text
王五  3 笔  1929.00    （499 + 780 + 650）
李四  4 笔  1708.90    （59.9 + 129 + 320 + 1200）
张三  5 笔  1647.40    （99.9 + 199 + 299.5 + 599 + 450）
```

**执行顺序拆解**：
1. `FROM users u LEFT JOIN orders o` → 确定数据源，做关联
2. `WHERE o.status = 1 AND o.created_at >= '2024-01-01'` → 过滤行
3. `GROUP BY u.id, u.username` → 分组
4. `SELECT` 中的聚合函数 `COUNT(o.id)`、`SUM(o.amount)` → 逐组计算
5. `HAVING total_amount > 100` → 过滤分组（注意：HAVING 在 GROUP BY 之后，WHERE 在之前）
6. `ORDER BY total_amount DESC` → 排序
7. `LIMIT 10` → 截取前 10 条

### 生产场景：按月份统计销售额

#### 表结构
| id             | user_id             | amount               | status             | created_at              |
| :------------- | :------------------ | :------------------- | :----------------- | :---------------------- |
| `INT` 主键自增 | `INT` 非空→users.id | `DECIMAL(10,2)` 非空 | `VARCHAR(20)` 非空 | `DATETIME` 默认当前时间 |

#### 查询语句
```sql
-- 需求：按月统计 2024 年各月销售额，并计算环比增长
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
WHERE o.created_at >= '2024-01-01'
  AND o.created_at < '2025-01-01'
  AND o.status = 1
GROUP BY DATE_FORMAT(o.created_at, '%Y-%m')
ORDER BY month;
```

**在这套数据上的预期结果**：

```text
2024-01  4 笔  1078.80  prev NULL    growth NULL
2024-02  4 笔  1558.00  prev 1078.80 growth 44.42
2024-03  4 笔  2648.50  prev 1558.00 growth 69.99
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
    SELECT DISTINCT user_id  -- 注意这里的集合是 user_id 才是两张表的 id 匹配
    FROM orders
    WHERE status = 1
);
```

**在这套数据上的预期结果**：两条查询都只返回张三 / 李四 / 王五——赵六、钱七没下过订单，被 EXISTS / IN 过滤掉。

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

**在这套数据上的预期结果**：每人最新一笔——张三 2024-03-10（订单 3）/ 李四 2024-03-05 08:30（订单 11）/ 王五 2024-03-18（订单 12），两种写法结果一致。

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



#### 查询语句
```sql
-- 查询：购买了商品 1（无线蓝牙耳机）的用户还买了什么
-- 生产场景：电商详情页"看了又看"推荐模块
SELECT DISTINCT p.name, COUNT(*) AS buy_count
FROM orders o
JOIN order_items oi ON oi.order_id = o.id
JOIN products p ON p.id = oi.product_id
WHERE o.user_id IN (
    -- 找到买过商品 1 的用户
    SELECT DISTINCT o2.user_id
    FROM orders o2
    JOIN order_items oi2 ON oi2.order_id = o2.id
    WHERE oi2.product_id = 1
)
AND oi.product_id != 1001           -- 排除商品 A 本身
GROUP BY p.id, p.name
ORDER BY buy_count DESC
LIMIT 10;
```

**在这套数据上的预期结果**：买过耳机（商品 1）的是张三（订单 1）和李四（订单 4），排除耳机本身后，两人买过的其他商品共 4 样：

```text
机械键盘            2   （张三订单 2 + 李四订单 5 各买一次）
USB-C 充电线        1   （张三订单 1）
笔记本电脑支架      1   （张三订单 3）
鼠标垫              1   （张三订单 3）
```

## 事务与锁

### 事务基础：ACID 特性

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

### 并发三大问题：脏读、不可重复读、幻读

事务隔离会带来以下问题（隔离级别不够时才会发生，见下一节表格）：

- **脏读（Dirty Read）——读到了别人未提交、可能回滚的数据**

```text
会话 A：UPDATE accounts SET balance = 900 WHERE id = 1;   -- 未提交
会话 B：SELECT balance FROM accounts WHERE id = 1;        -- 读到 900（隔离级别不够时）
会话 A：ROLLBACK;                                         -- 900 从未真实存在过
```

- **不可重复读（Non-repeatable Read）——同一事务内，同一行的两次读取结果不同（针对 UPDATE）**

```text
会话 B：BEGIN;
会话 B：SELECT balance FROM accounts WHERE id = 1;        -- 第一次读：1000
会话 A：UPDATE accounts SET balance = 900 WHERE id = 1; COMMIT;
会话 B：SELECT balance FROM accounts WHERE id = 1;        -- 第二次读：900（同一事务里值变了）
```

- **幻读（Phantom Read）——同一事务内，同一条件的两次读取行数不同（针对 INSERT/DELETE）**

```text
会话 B：BEGIN;
会话 B：SELECT COUNT(*) FROM orders WHERE user_id = 1;    -- 第一次读：5 行
会话 A：INSERT INTO orders (user_id, amount, status, created_at)
            VALUES (1, 88.00, 1, NOW()); COMMIT;
会话 B：SELECT COUNT(*) FROM orders WHERE user_id = 1;    -- 第二次读：6 行（多出"幻影行"）
```

一句话区分：**脏读=读到未提交；不可重复读=同一行的值变了（UPDATE）；幻读=结果集的行数变了（INSERT / DELETE）。**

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

#### 快照读与当前读

MVCC 带来一个容易踩坑的区别：同样是 `SELECT`，读到的数据版本可能完全不同。理解它，是写对并发控制逻辑的前提。

`accounts` 表已随环境准备建好（id=1，balance=1000），开两个会话可直接复现下面这段：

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

### 锁类型详解

先分清两种**锁模式**（对同一行的读写权限）：

| 锁模式 | 语句 | 其他事务能否读 | 能否改/删 |
|--------|------|---------------|-----------|
| 排他锁（X Lock） | `SELECT ... FOR UPDATE` / `UPDATE` / `DELETE` | 只能快照读（当前读会被阻塞） | 不能 |
| 共享锁（S Lock） | `SELECT ... LOCK IN SHARE MODE`（8.0 写法 `FOR SHARE`） | 可以（也能再加共享锁） | 不能 |

再按**锁粒度**看 InnoDB 的行级锁家族。以 users 表主键 id 1~5 为例：

```text
索引记录：       [1]        [2]        [3]        [4]        [5]
Next-Key 区间：(−∞,1]    (1,2]     (2,3]     (3,4]     (4,5]    (5,+∞)
                          └── Next-Key Lock = 间隙 + 记录（左开右闭）──┘

行锁（Record Lock）  ：只锁记录本身        WHERE id = 2              → 锁 [2]
间隙锁（Gap Lock）   ：只锁记录之间的空隙  WHERE id > 2 AND id < 4   → 锁 (2,4) 的空隙，防插入
Next-Key Lock       ：间隙 + 记录         WHERE id <= 3             → 锁 (2,3]
```

```sql
-- 行锁（Record Lock）：锁住索引记录
-- 在 WHERE 条件走索引时生效
SELECT * FROM users WHERE id = 1 FOR UPDATE;  -- 锁住 id=1 的行

-- 表锁：锁住整张表
-- 不走索引时，InnoDB 会锁住所有行（等价于表锁）
SELECT * FROM users WHERE username = '张三' FOR UPDATE;  -- username 无索引 → 锁全表

-- 间隙锁（Gap Lock）：锁住索引记录之间的间隙，防止幻读
-- 只在可重复读（RR）级别生效
-- 锁住 id > 2 AND id < 4 的间隙，不允许插入 id=3 的记录
SELECT * FROM users WHERE id BETWEEN 2 AND 4 FOR UPDATE;

-- Next-Key Lock：行锁 + 间隙锁，InnoDB 默认的锁机制
-- 锁住 id=3 的行，以及 (2, 3] 的间隙
SELECT * FROM users WHERE id > 2 AND id <= 3 FOR UPDATE;
```

### 乐观锁与悲观锁

两种并发控制思路：**悲观锁**假设冲突总会发生，先加锁再操作；**乐观锁**假设冲突很少，提交时才校验，冲突就重试。

| 方案 | 做法 | 优点 | 缺点 | 适用 |
|------|------|------|------|------|
| 原子 UPDATE（推荐） | `SET balance = balance - 1 WHERE ... AND balance >= 1` | 简单、无锁等待、天然防超卖 | 只能表达"够不够" | 额度/库存扣减 |
| 乐观锁 version | `UPDATE ... SET balance=..., version=version+1 WHERE version=?` | 无锁、适合多字段冲突 | 冲突要重试，高冲突下自旋多 | 偶发并发更新 |
| 悲观锁 FOR UPDATE | 先 `SELECT ... FOR UPDATE` 锁住行再 UPDATE | 逻辑直观、强一致 | 锁持有期间阻塞别人，易拖慢 | 扣减前需跨表校验 |

> 决策模型：纯"扣减且不能超"用原子 UPDATE 最省事；扣减前还要跨表校验、或要读后做复杂分支，才上 `FOR UPDATE` 悲观锁；version 乐观锁适合"偶尔冲突、冲突即重试"的多字段更新。

乐观锁的逐字实现（`version` 字段 + CAS + 冲突重试；products 表自带 version 字段，悲观锁的代码见下方库存扣减一节）：

> 摘自 `code/MySQL 进阶/src/lock.js`（运行：`npm run lock`）

```javascript
// 思路：更新时带上“我读到的版本号”，若期间被别人改过，version 对不上，affectedRows=0，则重试
async function optimisticBuy(pid) {
    for (let attempt = 1; attempt <= 3; attempt++) {
        const rows = await query('SELECT stock, version FROM products WHERE id = ?', [pid])
        const { stock, version } = rows[0]
        if (stock <= 0) return { ok: false, reason: '库存不足' }
        // 关键：WHERE 同时卡 stock>0 和 version 不变，保证“读到即写到”的原子性
        const [r] = await pool.query(
            'UPDATE products SET stock = stock - 1, version = version + 1 WHERE id = ? AND version = ?',
            [pid, version]
        )
        if (r.affectedRows === 1) return { ok: true, attempt }
        console.log('乐观锁冲突，第 ' + attempt + ' 次重试')
    }
    return { ok: false, reason: '重试 3 次仍失败' }
}
```

── 以下为生产演示区：三个场景全部建立在概念区之上，可实跑 ──

### 生产场景：库存扣减（行锁）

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

数据已在环境准备插入：users 的张三（id=1，余额 1000）与李四（id=2，余额 500），余额刚好够这两笔转账演示。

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

### 生产场景：防超卖（200 并发对照实验）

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

三种方案（原子 UPDATE / 乐观锁 / 悲观锁）的取舍与选型见上方「乐观锁与悲观锁」一节。

## 索引失效实战

本节 SQL 全部可以直接在演示库上跑：`phone` / `age` 列已随环境准备建好，演示索引在本节内现建。表只有 5~12 行，`rows` 数字不重要，**重点看 `type` / `key` 两列的变化**；「全表扫描很慢」的代价要等万行以上的表才体现，判据始终是 EXPLAIN。

### 生产场景 1：隐式类型转换

```sql
-- 环境准备里 phone 是 VARCHAR，先给它建个索引
CREATE INDEX idx_phone ON users(phone);

-- 索引失效：传入数字类型，MySQL 把「列」隐式转成数字再比，等价于对索引列套函数
EXPLAIN SELECT * FROM users WHERE phone = 13800138000;    -- type = ALL，idx_phone 用不上

-- 正确写法：保持类型一致
EXPLAIN SELECT * FROM users WHERE phone = '13800138000';  -- type = ref，命中 idx_phone
```

> 方向性提醒：失效只发生在**列被转换**时（字符串列 = 数字常量）。反过来「数字列 = 字符串常量」（如 `amount = '99.9'`）是常量被转换，列没被改造，**不会**让索引失效——很多面试题在这里挖坑。

### 生产场景 2：函数包裹索引列

```sql
-- 演示用：给 users.created_at、username 各建一个索引
CREATE INDEX idx_created ON users(created_at);
CREATE INDEX idx_username ON users(username);

-- 索引失效：对索引列使用函数（5 个用户都是 2024-01-01 注册，两种写法结果一样，差别在访问路径）
EXPLAIN SELECT * FROM users WHERE DATE(created_at) = '2024-01-01';  -- type = ALL
-- 正确写法：范围查询
EXPLAIN SELECT * FROM users WHERE created_at >= '2024-01-01'
    AND created_at < '2024-01-02';                                  -- type = range

-- 另一个常见例子：字符串函数
EXPLAIN SELECT * FROM users WHERE LEFT(username, 1) = '张';  -- type = ALL
-- 正确写法：LIKE 前缀匹配（利用索引有序性）
EXPLAIN SELECT * FROM users WHERE username LIKE '张%';
-- 演示库只有 5 行，优化器认为全表扫更快 → type = ALL；FORCE INDEX 才看得到它本来的样子：
EXPLAIN SELECT * FROM users FORCE INDEX (idx_username) WHERE username LIKE '张%';
-- type = range，key = idx_username（万行以上的表不需要 FORCE，优化器自己就会选）
```

### 生产场景 3：LIKE 前缀模糊

```sql
-- 索引失效：前缀模糊查询（B-Tree 按最左字符有序，'%' 打头就失去定位能力）
EXPLAIN SELECT * FROM users WHERE username LIKE '%张三%';   -- type = ALL
EXPLAIN SELECT * FROM users WHERE username LIKE '%张三';     -- type = ALL
-- 连 FORCE INDEX 都救不回来：左模糊在 B-Tree 里没有定位起点，这是原理层的失效

-- 走索引：后缀模糊（前缀匹配）
EXPLAIN SELECT * FROM users WHERE username LIKE '张三%';
-- 5 行小表上优化器仍选全表扫；大表上这条是 type = range，可用 FORCE INDEX 验证：
EXPLAIN SELECT * FROM users FORCE INDEX (idx_username) WHERE username LIKE '张三%';
-- type = range，key = idx_username
```

前缀模糊的替代方案（演示库数据太小，全文索引效果看不出来，作为方案记录）：
- 方案 1：搜索引擎（ES）—— 全文搜索场景
- 方案 2：MySQL 全文索引（FULLTEXT）

```sql
CREATE FULLTEXT INDEX ft_name ON users(username);
SELECT * FROM users WHERE MATCH(username) AGAINST('张三' IN BOOLEAN MODE);
```

### 生产场景 4：OR 条件

```sql
-- 索引失效：OR 条件中只要有一列没有索引，就不走索引
EXPLAIN SELECT * FROM users WHERE username = '张三' OR age = 25;  -- age 无索引 → type = ALL

-- 正确写法 1：UNION 替代 OR（两段各自走索引）
SELECT * FROM users WHERE username = '张三'
UNION
SELECT * FROM users WHERE age = 25;

-- 正确写法 2：给 age 也加索引
CREATE INDEX idx_age ON users(age);
EXPLAIN SELECT * FROM users WHERE username = '张三' OR age = 25;
-- 大表上会走 index_merge（两个索引各查各的再合并）；
-- 演示库只有 5 行，优化器多半仍选全表扫——扫 5 行比两次索引查找更便宜，这正是优化器的理性
```

### 生产场景 5：不等条件导致索引失效

```sql
-- status 是 TINYINT（1 正常 / 2 冻结 / 3 注销），没有索引
-- 无索引列上的不等条件只能全表扫
EXPLAIN SELECT * FROM users WHERE status != 3;  -- type = ALL

-- 索引列上的 NOT IN 不一定失效：主键被拆成两段范围扫描
EXPLAIN SELECT * FROM users WHERE id NOT IN (1, 2, 3);  -- type = range，key = PRIMARY

-- 真正的优化思路：不等条件命中面太大时，反过来查等值的小集合
SELECT * FROM users WHERE status = 1;  -- 5 人里 4 人是正常态，此处仍是全表扫；
                                       -- 若 status 有索引且「正常」占比很小，这条才会走索引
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
WHERE user_id = 1 AND status = 1
ORDER BY created_at DESC
LIMIT 20;   -- 两个索引都能用：演示库上优化器选了 idx_user_created 倒序扫描
            -- （user_id 等值下倒序扫天然按 created_at DESC，同样零 filesort）；
            -- 数据量大、status 过滤效果明显时，(user_id, status, created_at) 才是更优解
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
-- 选择一个最小的非空索引列，强制绕开聚簇索引
SELECT COUNT(*) FROM orders USE INDEX (idx_user_created);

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
-- 索引失效实战一节建的 idx_username：二级索引叶子节点天然存着主键 id
-- 所以 (username, id) 两列都在索引里
SELECT id, username FROM users WHERE username = '张三';
-- 5 行小表上优化器仍选全表扫；FORCE INDEX 才看得到覆盖索引生效：
EXPLAIN SELECT id, username FROM users FORCE INDEX (idx_username) WHERE username = '张三';
-- Extra 中会出现 "Using index"（覆盖索引，不回表）
```

### 分页优化

```sql
-- 传统分页：越往后越慢（OFFSET 越大，扫描越多）
-- 演示库只有 5 行，用 LIMIT 2 OFFSET 3（跳过前 3 行取 2 行）示意
SELECT * FROM users ORDER BY id LIMIT 2 OFFSET 3;

-- 游标分页：利用索引，不管翻到第几页都很快
SELECT * FROM users WHERE id > 3 ORDER BY id LIMIT 2;
```

### 生产场景：慢查询排查实战

#### 表结构

**orders 表**（复用上方定义，追加索引）

| 索引名 | 列 | 说明 |
|:---|:---|:---|
| `idx_created_at` | `created_at` | 加速范围查询（本节现建，环境准备的 DDL 里没有它） |

#### 示例数据

orders 用环境准备插入的 12 笔订单即可，本节只需补建时间索引：

```sql
-- 追加时间索引（本节的主角：有它才对比得出「函数包裹索引列」的差距）
CREATE INDEX idx_created_at ON orders (created_at);
```

**完整排查流程**：发现慢查询 → 定位语句 → EXPLAIN 分析 → 优化 → 验证

```sql
-- 1. 开启慢查询日志（生产 my.cnf 配置，示意——Docker 演示库不必开）
slow_query_log = ON
slow_query_log_file = /var/log/mysql/slow.log
long_query_time = 1          -- 超过 1 秒的查询记录到慢查询日志
log_queries_not_using_indexes = ON  -- 没走索引的查询也记录

-- 2. 查看慢查询日志（生产常用 pt-query-digest 分析）
-- 用 MySQL 直接查看最近 5 条慢查询
SELECT * FROM mysql.slow_log ORDER BY start_time DESC LIMIT 5\G

-- 3. 发现一条慢查询（生产日志口径：千万行表才跑得出秒级耗时；
--    演示库只有 12 行，重点看下面 EXPLAIN 的 type 与扫描行数差）
-- # Query_time: 3.2s  Lock_time: 0.1s  Rows_examined: 5000000
-- SELECT * FROM orders WHERE DATE(created_at) = '2024-01-15';

-- 4. EXPLAIN 分析
EXPLAIN SELECT * FROM orders WHERE DATE(created_at) = '2024-01-15'\G
-- type: ALL（全表扫描！）
-- rows: 12（整表 12 行一行不落——对索引列套函数，idx_created_at 失效）

-- 5. 优化：改为范围查询，走索引
EXPLAIN SELECT * FROM orders WHERE created_at >= '2024-01-15'
    AND created_at < '2024-01-16'\G
-- type: range（索引范围扫描）
-- rows: 2（2024-01-15 当天有订单 1、8 两笔）
-- Extra: Using index condition（走了索引下推 ICP）

-- 6. 验证优化效果
-- 扫描行数 12 → 2；生产千万行表上这个差值就是 3.2s → 0.02s 的来源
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



## 配套代码

本篇的可运行示例在仓库 `node/mysql/code/MySQL 进阶`（建库建表与演示数据的 SQL 全部内联在篇首环境准备，复制执行即可；mysql2 原生 CRUD / JOIN 脚本与 TypeORM 全解见《MySQL 操作篇》）。

| 脚本 | npm script | 对应小节 |
| --- | --- | --- |
| `code/MySQL 进阶/sql/explain-cases.sql` | 在 MySQL 客户端逐条执行 | 索引原理：EXPLAIN 十条用例 |
| `code/MySQL 进阶/src/explain.js` | `npm run explain` | 索引原理：EXPLAIN 六列读法（10 条用例自动打印） |
| `code/MySQL 进阶/src/transaction.js` | `npm run tx` | 事务与锁：ACID 原子性 |
| `code/MySQL 进阶/src/lock.js` | `npm run lock` | 事务与锁：乐观锁与悲观锁 / 库存扣减（FOR UPDATE） |
| `code/MySQL 进阶/src/oversell.js` | `npm run oversell` | 事务与锁：防超卖（200 并发对照实验） |


