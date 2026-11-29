// mysql2 三件事：连接池、预处理防注入、事务
// 运行：npm run mysql（需要本机 3306 有 MySQL，root/root；脚本自己建表、自己清理）
const mysql = require('mysql2/promise')

async function main() {
    const pool = mysql.createPool({
        host: '127.0.0.1',
        user: 'root',
        password: 'root',
        database: 'mysql_demo',
        waitForConnections: true,
        connectionLimit: 5
    })

    // 0. 准备演示表（幂等）
    await pool.query(`DROP TABLE IF EXISTS pool_users`)
    await pool.query(`
        CREATE TABLE pool_users (
            id INT PRIMARY KEY AUTO_INCREMENT,
            name VARCHAR(50) NOT NULL,
            balance DECIMAL(10, 2) NOT NULL DEFAULT 0
        ) ENGINE=InnoDB
    `)

    // 1. 连接池：query 每次从池里借连接，用完自动归还
    const [rows] = await pool.query('INSERT INTO pool_users (name, balance) VALUES (?, ?), (?, ?)', [
        'alice',
        100,
        'bob',
        50
    ])
    console.log(`INSERT affectedRows = ${rows.affectedRows}`)

    const [users] = await pool.query('SELECT id, name, balance FROM pool_users')
    console.log('SELECT:', JSON.stringify(users))

    // 2. 预处理（execute）：参数只当数据，SQL 结构永远来自代码
    const evil = "' OR '1'='1"
    const [safe] = await pool.execute('SELECT * FROM pool_users WHERE name = ?', [evil])
    console.log(`execute 防注入: evil=${JSON.stringify(evil)} → 命中 ${safe.length} 行`)

    // 3. 事务：转账一半成功一半失败，必须整体回滚
    const conn = await pool.getConnection()
    try {
        await conn.beginTransaction()
        await conn.execute('UPDATE pool_users SET balance = balance - 30 WHERE name = ?', ['alice'])
        await conn.execute('UPDATE pool_users SET balance = balance + 30 WHERE name = ?', ['bob'])
        // 模拟业务失败：给不存在的账户加钱不会报错，这里手动抛出
        throw new Error('风控拦截：账户异常，整笔回滚')
    } catch (err) {
        await conn.rollback()
        console.log(`事务回滚: ${err.message}`)
    } finally {
        conn.release()
    }

    const [afterRollback] = await pool.query('SELECT name, balance FROM pool_users ORDER BY id')
    console.log('回滚后:', JSON.stringify(afterRollback.map(u => `${u.name}=${u.balance}`)))

    // 4. 成功的事务：同样的流程不再抛错
    const conn2 = await pool.getConnection()
    try {
        await conn2.beginTransaction()
        await conn2.execute('UPDATE pool_users SET balance = balance - 30 WHERE name = ?', ['alice'])
        await conn2.execute('UPDATE pool_users SET balance = balance + 30 WHERE name = ?', ['bob'])
        await conn2.commit()
        console.log('事务提交成功')
    } catch (err) {
        await conn2.rollback()
        throw err
    } finally {
        conn2.release()
    }

    const [final] = await pool.query('SELECT name, balance FROM pool_users ORDER BY id')
    console.log('提交后:', JSON.stringify(final.map(u => `${u.name}=${u.balance}`)))

    await pool.end()
}

main().catch(err => {
    console.error(err)
    process.exit(1)
})
