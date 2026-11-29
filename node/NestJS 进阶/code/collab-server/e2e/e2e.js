/**
 * 实时协作平台 e2e：node e2e.js <01|02|03|04|05|06|all>
 * 服务端：npm start（HTTP 3100 / TCP 3201，需本机 Redis 6379）
 */
const { io } = require('socket.io-client')

const BASE = 'http://127.0.0.1:3100'
const results = []

function check(name, ok, detail = '') {
    results.push({ name, ok, detail })
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`)
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

async function http(method, path, body) {
    const res = await fetch(BASE + path, {
        method,
        headers: body ? { 'content-type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined
    })
    let data = null
    try {
        data = await res.json()
    } catch {}
    return { status: res.status, data, headers: res.headers }
}

function waitEvent(socket, event, timeoutMs = 3000) {
    return new Promise(resolve => {
        const timer = setTimeout(() => resolve(null), timeoutMs)
        socket.once(event, payload => {
            clearTimeout(timer)
            resolve(payload)
        })
    })
}

function connect(token) {
    return new Promise((resolve, reject) => {
        const socket = io(BASE, { auth: { token } })
        socket.once('connect', () => resolve(socket))
        socket.once('authError', msg => reject(new Error('authError: ' + msg)))
        socket.once('connect_error', err => reject(new Error('connect_error: ' + err.message)))
    })
}

async function getToken(userId, name) {
    const res = await http('POST', '/auth/token', { userId, name })
    return res.data.token
}

// ============ 01 WebSocket 网关 ============
async function scenario01() {
    console.log('\n=== 场景 01：WebSocket 网关（鉴权 / 房间广播 / HTTP 触发 / 私信）===')
    const bad = io(BASE, { auth: { token: 'not-a-jwt' } })
    const kicked = await waitEvent(bad, 'authError', 2000)
    check('坏 token 连接被拒', kicked !== null, String(kicked))
    bad.close()

    const alice = await connect(await getToken(1, 'alice'))
    const bob = await connect(await getToken(2, 'bob'))
    check('两个合法连接上线', alice.connected && bob.connected)

    bob.emit('join', { room: 'r1' })
    await sleep(300) // bob 先进房，之后监听 alice 的 join 广播（排除 bob 自己的事件）
    const bobJoined = await new Promise(resolve => {
        bob.once('user:joined', resolve)
        alice.emit('join', { room: 'r1' })
    })
    check('join 房间广播给同房间成员', bobJoined?.name === 'alice', JSON.stringify(bobJoined))

    alice.emit('join', { room: 'r1' })
    await sleep(200)
    const bobGotMsg = waitEvent(bob, 'message', 2000)
    alice.emit('message', { room: 'r1', content: '大家好' })
    const got = await bobGotMsg
    check('房间内广播收到消息', got?.content === '大家好' && got?.fromName === 'alice', got ? got.content : 'null')

    const bobPrivate = waitEvent(bob, 'private', 2000)
    alice.emit('private', { to: 2, content: '这条只发给你' })
    const priv = await bobPrivate
    check('私信定向投递', priv?.content === '这条只发给你', priv ? priv.content : 'null')

    const bobNotice = waitEvent(bob, 'notice', 2000)
    await http('POST', '/notify', { event: 'notice', data: { text: '由 HTTP 接口触发的广播' } })
    const notice = await bobNotice
    check('HTTP 接口触发 WS 广播', notice?.text === '由 HTTP 接口触发的广播', notice ? notice.text : 'null')

    alice.close()
    bob.close()
    await sleep(300)
}

// ============ 02 定时任务 ============
async function scenario02() {
    console.log('\n=== 场景 02：定时任务（统计广播 / 快照落盘）===')
    const alice = await connect(await getToken(1, 'alice'))
    const statsEvent = await waitEvent(alice, 'stats', 7000)
    check('WS 收到周期统计广播', statsEvent?.onlineCount >= 1, JSON.stringify(statsEvent))

    const s1 = await http('GET', '/stats/snapshot')
    await sleep(5300)
    const s2 = await http('GET', '/stats/snapshot')
    check(
        '统计快照每 5s 刷新',
        s1.data?.ts !== s2.data?.ts && s2.data?.onlineCount >= 1,
        `ts ${s1.data?.ts} -> ${s2.data?.ts}`
    )

    const jobName = 'e2e-dynamic-' + Date.now()
    const created = await http('POST', '/stats/jobs', { name: jobName, cron: '*/2 * * * * *' })
    const duplicated = await http('POST', '/stats/jobs', { name: jobName, cron: '*/2 * * * * *' })
    const stopped = await http('DELETE', '/stats/jobs/' + jobName)
    const stoppedAgain = await http('DELETE', '/stats/jobs/' + jobName)
    check(
        '动态任务注册/防重/停止',
        created.data?.created === true &&
            duplicated.data?.created === false &&
            stopped.data?.stopped === true &&
            stoppedAgain.data?.stopped === false,
        `create=${created.data?.created} dup=${duplicated.data?.created} stop=${stopped.data?.stopped} again=${stoppedAgain.data?.stopped}`
    )
    alice.close()
    await sleep(200)
}

// ============ 03 消息队列 ============
async function scenario03() {
    console.log('\n=== 场景 03：消息队列（广播旁路落库 / 失败重试）===')
    const alice = await connect(await getToken(1, 'alice'))
    alice.emit('join', { room: 'r1' })
    await sleep(300)
    alice.emit('message', { room: 'r1', content: '第一条要持久化的消息' })
    await sleep(1500)
    const msgs = await http('GET', '/rooms/r1/messages')
    check(
        '消息经队列落库',
        msgs.data?.some?.(m => m.content === '第一条要持久化的消息'),
        `共 ${msgs.data?.length ?? 0} 条`
    )

    const before = await http('GET', '/queue/stats')
    alice.emit('message', { room: 'r1', content: 'boom 模拟存储故障' })
    await sleep(4500) // attempts=3 * backoff 1s
    const after = await http('GET', '/queue/stats')
    check(
        '失败任务按 attempts 重试后进 failed',
        after.data.failed > (before.data.failed ?? 0) || after.data.failed >= 1,
        `failed ${before.data.failed} -> ${after.data.failed}`
    )
    alice.close()
    await sleep(200)
}

// ============ 04 房间缓存 ============
async function scenario04() {
    console.log('\n=== 场景 04：房间聚合缓存（Cache Aside + 写路径失效）===')
    await http('POST', '/rooms?name=缓存演示&ownerId=1')
    const list = await http('GET', '/rooms')
    const roomId = list.data[list.data.length - 1].id

    const first = await http('GET', `/rooms/${roomId}/full`)
    check('首次读取回源（cached=false）', first.data?.cached === false)

    const second = await http('GET', `/rooms/${roomId}/full`)
    check('二次读取命中缓存（cached=true）', second.data?.cached === true)

    const alice = await connect(await getToken(1, 'alice'))
    alice.emit('join', { room: roomId })
    await sleep(300)
    const third = await http('GET', `/rooms/${roomId}/full`)
    check(
        '成员变动后缓存已失效（cached=false 且 members 含新成员）',
        third.data?.cached === false && third.data?.members?.includes('1'),
        JSON.stringify(third.data?.members)
    )
    alice.close()
    await sleep(200)
}

// ============ 05 限流 ============
async function scenario05() {
    console.log('\n=== 场景 05：限流（WS 消息窗口 + HTTP 接口窗口）===')
    const alice = await connect(await getToken(1, 'alice'))
    alice.emit('join', { room: 'r1' })
    await sleep(200)

    let rateLimitedSeen = false
    alice.on('rateLimited', payload => {
        rateLimitedSeen = true
        global.__rlPayload = payload
    })
    for (let i = 0; i < 12; i++) alice.emit('message', { room: 'r1', content: `刷屏消息 ${i}` })
    await sleep(1200)
    check('WS 消息超限收到 rateLimited', rateLimitedSeen, JSON.stringify(global.__rlPayload))

    let got429 = 0
    let last429 = null
    for (let i = 0; i < 6; i++) {
        const res = await http('POST', '/rooms?name=x' + i + '&ownerId=1')
        if (res.status === 429) {
            got429++
            last429 = res.data?.message
        }
    }
    check('POST /rooms 超过 5 次/10s 后返回 429', got429 >= 1, `429 次数=${got429} ${last429 ?? ''}`)
    alice.close()
    await sleep(200)
}

// ============ 06 微服务 ============
async function scenario06() {
    console.log('\n=== 场景 06：微服务（HTTP → ClientProxy → TCP）===')
    const alice = await connect(await getToken(1, 'alice'))
    await sleep(200)
    const res = await http('GET', '/remote/stats')
    check(
        'TCP 微服务返回统计',
        res.status === 200 && res.data?.via === 'TCP microservice' && res.data?.onlineCount >= 1,
        JSON.stringify(res.data)
    )
    alice.close()
    await sleep(200)
}

async function main() {
    const scenario = process.argv[2] ?? 'all'
    const start = Date.now()
    if (scenario === '01' || scenario === 'all') await scenario01()
    if (scenario === '03' || scenario === 'all') await scenario03()
    if (scenario === '06' || scenario === 'all') await scenario06()
    if (scenario === '02' || scenario === 'all') await scenario02()
    if (scenario === '04' || scenario === 'all') await scenario04()
    if (scenario === '05') await sleep(10500) // 独立跑也先把 HTTP 窗口等干净
    if (scenario === '05' || scenario === 'all') await scenario05()

    const failed = results.filter(r => !r.ok)
    console.log(
        `\n========== e2e 结果：${results.length - failed.length}/${results.length} 通过，用时 ${(
            (Date.now() - start) /
            1000
        ).toFixed(1)}s ==========`
    )
    if (failed.length > 0) {
        failed.forEach(f => console.log(`  FAIL ${f.name} ${f.detail}`))
        process.exit(1)
    }
}

main().catch(err => {
    console.error('e2e 异常退出：', err)
    process.exit(1)
})
