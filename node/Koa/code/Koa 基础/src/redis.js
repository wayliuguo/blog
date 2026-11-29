// Koa + ioredis：缓存中间件（洋葱模型的天然场景）+ 限流中间件
// 运行：npm run redis（需要本机 6379 有 Redis，密码 redis123）
const Redis = require('ioredis')
const Koa = require('koa')

async function main() {
    const redis = new Redis({ host: '127.0.0.1', port: 6379, password: 'redis123' })
    const fakeDB = new Map([['article:1', { id: 1, title: 'Koa 洋葱模型' }]])

    const app = new Koa()

    // ① 缓存中间件：进内层前查缓存（命中直接短路返回），内层算完在"返回侧"回填
    // 洋葱模型让"读缓存 → 业务 → 回填"收在同一个中间件里，Express 的线性模型要拆两处
    function cache(prefix, ttlSec = 60) {
        return async (ctx, next) => {
            const key = `${prefix}:${ctx.path}`
            const hit = await redis.get(key)
            if (hit) {
                ctx.set('X-Cache', 'hit')
                ctx.body = JSON.parse(hit)
                return
            }
            await next()
            if (ctx.status === 200 && ctx.body) {
                await redis.set(key, JSON.stringify(ctx.body), 'EX', ttlSec)
                ctx.set('X-Cache', 'miss')
            }
        }
    }

    // ② 限流中间件：INCR 计数 + 窗口号进 key
    function rateLimit({ windowSec = 10, max = 3 } = {}) {
        return async (ctx, next) => {
            const windowNo = Math.floor(Date.now() / (windowSec * 1000))
            const key = `koa-rate:${ctx.ip}:${windowNo}`
            const count = await redis.incr(key)
            if (count === 1) await redis.expire(key, windowSec)
            if (count > max) {
                ctx.status = 429
                ctx.body = { code: 'TOO_MANY_REQUESTS', message: `窗口内第 ${count} 次，上限 ${max} 次` }
                return
            }
            ctx.set('X-RateLimit-Remaining', String(Math.max(0, max - count)))
            await next()
        }
    }

    // 挂载顺序：先限流再缓存——被限流打掉的请求不应该消耗缓存回源
    app.use(rateLimit({ windowSec: 10, max: 3 }))
    app.use(cache('koa-demo'))

    app.use(async ctx => {
        if (ctx.path === '/article/1') {
            ctx.body = fakeDB.get('article:1')
        } else {
            ctx.status = 404
        }
    })

    // 自打请求：读两次文章（miss → hit），再连打 4 次（第 4 次被限流）
    await request(app, 'GET', '/article/1')
    await request(app, 'GET', '/article/1')
    for (let i = 0; i < 4; i++) await request(app, 'GET', '/article/1')

    await redis.quit()
}

const http = require('node:http')
function request(app, method, path, body) {
    return new Promise(resolve => {
        const server = app.listen(0, async () => {
            const { port } = server.address()
            const req = http.request({ host: '127.0.0.1', port, method, path }, res => {
                let chunks = ''
                res.on('data', c => (chunks += c))
                res.on('end', () => {
                    console.log(
                        `  ${method} ${path} → ${res.statusCode}  X-Cache: ${
                            res.headers['x-cache'] || '-'
                        }  Remaining: ${res.headers['x-ratelimit-remaining'] || '-'}  ${chunks}`
                    )
                    server.close()
                    resolve()
                })
            })
            if (body) req.write(JSON.stringify(body))
            req.end()
        })
    })
}

main().catch(err => {
    console.error(err)
    process.exit(1)
})
