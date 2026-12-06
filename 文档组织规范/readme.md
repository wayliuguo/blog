## 合理的嵌套目录
属于递进关联关系的，需要按照目录层级进行组织。
```
## SQL 基础
- 查询（SELECT）
- 插入（INSERT）
- 更新（UPDATE）
- 删除（DELETE）
- ...
### 查询（SELECT）
### 插入（INSERT）
### 更新（UPDATE）
### 删除（DELETE）
### ...
```

## 内容表达需要结构化
```
### SQL 语句的完整执行顺序
```
SELECT   DISTINCT  列名       -- 6. 选择需要的列，去重
  FROM  表名                  -- 1. 确定数据来源
  JOIN  其他表   ON 条件       -- 2. 关联其他表
 WHERE  条件                  -- 3. 过滤行
 GROUP BY  列名               -- 4. 分组
HAVING  分组条件              -- 5. 过滤分组
 ORDER BY  列名               -- 7. 排序
 LIMIT  数量 OFFSET 偏移       -- 8. 分页
```
- 记忆顺序：FROM → JOIN → WHERE → GROUP BY → HAVING → SELECT → DISTINCT → ORDER BY → LIMIT
- 例子：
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
- WHERE 和 HAVING 的区别：
 - WHERE 在分组前过滤行，不能使用聚合函数；
 - HAVING 在分组后过滤组，只能使用聚合函数或 GROUP BY 中的列；
```

## 配套代码组织
- 如果是有一定复杂度需要配套代码进行验证加深理解的，需要提供配套代码
- 配套代码的目录放在与文档目录同级的目录的 code 目录下
- code 目录下的目录结构与文档名称保持一致，如
  - 文档目录：
    - MySQL 基础
    - MySQL 进阶
    - MySQL 操作
  - 配套代码目录：
    - MySQL 基础
    - MySQL 进阶
    - MySQL 操作
- 文档中不要再重复交代配套代码的出处

## 适当的代码说明
摘自相对位置（如：./code/Express 基础/src/http-baseline.js），只写来源，不写运行命令。
```
const http = require('node:http')

const server = http.createServer((req, res) => {
    if (req.url === '/user') {
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ id: 1, name: 'well' }))
    } else {
        res.statusCode = 404
        res.end('Not Found')
    }
})

server.listen(3000, () => {
    console.log('node:http 版本运行在 http://localhost:3000')
})
```

- 运行方式统一写在专题总纲或章节的「启动」段，配套代码 README 的脚本清单是唯一出处；
- 确需区分脚本时，在该小节正文另起一句说明（如「该文件由 `pnpm start:kafka` 单独启动」），不要挂在「摘自」行尾。


## 适当使用表格或ASCII图表表达复杂的关系或流程
```
- 表示用户表：
```
| id | username | email | created_at |
|:---|:---|:---|:---|
| `INT` 主键自增 | `VARCHAR(50)` 非空 | `VARCHAR(100)` 非空 | `DATETIME` 默认当前时间 |
```
- libuv 事件循环
```
┌─────────────────────────┐
│         timers          │  setTimeout / setInterval
└────────────┬────────────┘
             │
             ▼
┌─────────────────────────┐
│    pending callbacks    │  推迟到下一轮的系统回调
└────────────┬────────────┘
             │
             ▼
┌─────────────────────────┐
│      idle / prepare     │  Node 内部使用
└────────────┬────────────┘
             │
             ▼
┌─────────────────────────┐
│          poll           │  I/O 事件处理核心
└────────────┬────────────┘
             │
             ▼
┌─────────────────────────┐
│         check           │  setImmediate
└────────────┬────────────┘
             │
             ▼
┌─────────────────────────┐
│     close callbacks     │  资源关闭回调
└────────────┬────────────┘
             │
             └───────────► 下一轮
```
```

## 禁忌行为
- 不需要文档开头的信息引言冗余，如：
  ```
    # xxx
    这是xxx，配套代码是什么？本篇做了什么？
    ## 标题
  ```
  - 这里的开头的表达就冗余，不需要交代过多的过多的引言信息
- 表达上要结构化，不能是散乱的,如
  ```
  // 反例
  ## MySQL
  MySQL 基础的有查询、插入、更新、删除等操作，查询语句为：xxx

  // 正例
  ## MySQL
   - 查询（SELECT）
     ...
   - 插入（INSERT）
   - 更新（UPDATE）
   - 删除（DELETE）
   - ...
  ```
- 文档中不需要把配套代码在文档中一个目录交代
- 章节目录不要体现序号
  ```
  // 反例
  ### ① xxx
  ###② xxx
  ```
- 代码文件名不要使用序号，如：01-xxx.ts