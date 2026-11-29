# MySQL 基础

> 本篇只讲概念，不挂配套代码、不造数据。把演示库跑起来、造演示数据见《MySQL 进阶》篇首「环境准备」；在 Node 里怎么用（mysql2 原生与 TypeORM）见《MySQL 操作篇》。

## 什么是关系型数据库

关系型数据库将数据存储在**表（Table）**中，表之间通过**外键（Foreign Key）**建立关联。

### 类比 Excel

```
Excel 工作表                  MySQL 表
┌────────┬────────┬──────┐   ┌────┬──────┬──────┐
│ 姓名   │ 年龄   │ 城市 │   │ id │ name │ age  │
├────────┼────────┼──────┤   ├────┼──────┼──────┤
│ 张三   │ 25     │ 北京 │   │ 1  │ 张三 │ 25   │
│ 李四   │ 30     │ 上海 │   │ 2  │ 李四 │ 30   │
└────────┴────────┴──────┘   └────┴──────┴──────┘
                              行（Row） 列（Column）
```

## SQL 基础

### 查询（SELECT）

日常最高频的读操作——条件 + 排序 + 限制一条龙：

```sql
SELECT id, username, email, balance FROM users WHERE status = 1 ORDER BY id LIMIT 5
```

其余常用语法变体：

```sql
-- 查询所有列
SELECT * FROM users;

-- 条件过滤
SELECT * FROM users WHERE balance > 500;

-- 排序
SELECT id, username, created_at FROM users ORDER BY created_at DESC;  -- 降序
SELECT id, username, created_at FROM users ORDER BY created_at ASC;   -- 升序

-- 限制数量
SELECT * FROM users LIMIT 10;           -- 取前 10 条
SELECT * FROM users LIMIT 10 OFFSET 20; -- 第 21-30 条（分页）
```

### 插入（INSERT）

```sql
INSERT INTO users (email, username, status) VALUES ('zhangsan@example.com', '张三', 1);
```

在程序里写 INSERT 时，值一律用 `?` 占位符交给驱动转义——为什么不把变量拼进 SQL，见《MySQL 操作篇》参数化查询一节。

### 更新（UPDATE）

```sql
UPDATE users SET balance = balance + 100 WHERE id = 1
```

**注意：一定要加 WHERE，否则更新所有行！** 执行后看 `affectedRows`（实际改到的行数）——命中 0 行常意味着「目标数据不存在」。

### 删除（DELETE）

```sql
DELETE FROM users WHERE id = 1
```

同样**一定要加 WHERE，否则删除所有行**！

## 表设计基础

### 数据类型

一个典型的用户表长这样：

```sql
CREATE TABLE users (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  email       VARCHAR(191)    NOT NULL,                 -- 登录账号
  username    VARCHAR(64)     NOT NULL,
  status      TINYINT         NOT NULL DEFAULT 1,        -- 1=正常 2=冻结 3=注销（低区分度，故意不建单列索引）
  balance     DECIMAL(10,2)   NOT NULL DEFAULT 0.00,    -- 账户余额
  version     INT             NOT NULL DEFAULT 1,        -- 乐观锁版本号
  created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户表';
```

几个类型选择的惯例：

- 主键用 `BIGINT UNSIGNED AUTO_INCREMENT`，别省
- 金额一律 `DECIMAL`，不用 `FLOAT/DOUBLE`（浮点误差在钱上不可接受）
- 少量枚举值用 `TINYINT`（如 `status`），省空间
- 字符集统一 `utf8mb4`——旧 `utf8` 只有 3 字节，存不了 emoji

### 表关系

```
一对一（1:1）：用户 ↔ 身份证
一对多（1:N）：用户 ↔ 订单（一个用户有多个订单）
多对多（N:N）：学生 ↔ 课程（需要中间表）
```

### 外键与逻辑关联

一对多关系落到表上，就是「多的一方存对方的主键」。订单表关联用户表：

```sql
CREATE TABLE orders (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     BIGINT UNSIGNED NOT NULL,                 -- 下单用户
  amount      DECIMAL(10,2)   NOT NULL DEFAULT 0.00,    -- 订单金额
  status      TINYINT         NOT NULL DEFAULT 1,
  created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_user_created (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='订单表';
```

两点设计意图：

- `user_id` 只是普通列 + 联合索引，**没有声明 FOREIGN KEY**——示例库刻意用逻辑关联，把注意力放在索引与查询本身；要不要物理外键属于团队约定（取舍见下方范式与反范式）
- 关联列类型必须一致：`orders.user_id` 与 `users.id` 同为 `BIGINT UNSIGNED`，类型或字符集不一致是加外键报 `errno 150` 的最常见原因

## 连接查询

### INNER JOIN（内连接）

只返回两个表中匹配的数据——只有下过单的用户才出现：

```sql
SELECT u.id, u.username, o.id AS order_id, o.amount
FROM users u
INNER JOIN orders o ON o.user_id = u.id
ORDER BY o.id
LIMIT 10
```

### LEFT JOIN（左连接）

返回左表所有数据，右表没有匹配的显示 NULL。配合 `IS NULL` 就能捞出「从没下过单」的用户：

```sql
SELECT u.id, u.username
FROM users u
LEFT JOIN orders o ON o.user_id = u.id
WHERE o.id IS NULL
LIMIT 10
```

### 关联聚合（JOIN + GROUP BY）

JOIN 之后接聚合，按用户汇总订单数与总金额：

```sql
SELECT u.id, u.username, COUNT(o.id) AS order_cnt, SUM(o.amount) AS total_amount
FROM users u
LEFT JOIN orders o ON o.user_id = u.id
GROUP BY u.id, u.username
HAVING order_cnt > 0
ORDER BY order_cnt DESC
LIMIT 10
```

`GROUP BY` 必须包含 SELECT 里的非聚合列；`HAVING` 在分组后过滤，`order_cnt > 0` 把没下过单的用户滤掉。

## 范式与反范式

### 三大范式（简化版）

| 范式 | 规则 | 反例 |
|------|------|------|
| 第一范式（1NF） | 每列不可再分 | 一个字段存多个电话号码 |
| 第二范式（2NF） | 非主键列完全依赖主键 | 订单表里存了用户姓名（只依赖用户 ID） |
| 第三范式（3NF） | 非主键列不依赖其他非主键列 | 订单表里存了用户的城市（城市依赖于用户） |

### 实际项目中的取舍

- 严格遵循范式 → 减少数据冗余，但查询需要更多 JOIN
- 适当反范式 → 查询更快，但更新时需要维护冗余数据

> 实际项目中，**大多数情况下适当反范式是可接受的**，以查询性能换取数据一致性。

比如 `orders` 只存 `user_id`，要用户名得 JOIN 回 `users`，不冗余存用户名（守住范式）；要不要物理外键、要不要冗余字段，交给团队按查询压力与一致性要求权衡。

## 下一步

- 把演示库跑起来（Docker + 建库建表 + 造数）：《MySQL 进阶》篇首「环境准备」
- 索引原理、事务与锁、查询优化：《MySQL 进阶》
- 在 Node 里怎么用（mysql2 原生连接池 / TypeORM 全解）：《MySQL 操作篇》

---
