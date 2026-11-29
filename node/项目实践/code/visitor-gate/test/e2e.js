/**
 * visitor-gate e2e 全链路验证（17 checks，6 场景）
 * 前置：通知服务（3102/28888）与主应用（3100）均已启动，数据库已按 sql/schema.sql 初始化。
 * 运行：node test/e2e.js
 */
'use strict'
const { io } = require('socket.io-client')

const BASE = 'http://localhost:3100/api'
const NOTIFY = 'http://localhost:3102/notify/sent'

let pass = 0
let fail = 0
function check(name, cond, extra) {
    if (cond) {
        pass++
        console.log(`  ✓ ${name}`)
    } else {
        fail++
        console.log(`  ✗ ${name}${extra ? ' -> ' + JSON.stringify(extra).slice(0, 200) : ''}`)
    }
}

async function api(method, path, { token, body, raw } = {}) {
    const headers = { 'Content-Type': 'application/json' }
    if (token) headers.Authorization = 'Bearer ' + token
    const res = await fetch(BASE + path, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined
    })
    const json = await res.json()
    return { status: res.status, json, data: json.data }
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

/** 连一个带 JWT 的 socket.io 客户端 */
function wsConnect(token, onEvents) {
    const socket = io('http://localhost:3100/ws', { auth: { token } })
    for (const [event, handler] of Object.entries(onEvents)) {
        socket.on(event, handler)
    }
    return socket
}

function iso(offsetMinutes) {
    return new Date(Date.now() + offsetMinutes * 60000).toISOString()
}

async function main() {
    console.log('===== 场景 1：健康检查与四角色登录 =====')
    const health = await api('GET', '/health')
    check('01 health 200', health.status === 200 && health.data.status === 'ok', health)

    const login = async u => api('POST', '/auth/login', { body: { username: u, password: '123456' } })
    const emp = await login('employee01')
    const empB = await login('employee02') // 行政部员工（跨部门权限对照）
    const admin = await login('admin01')
    const guard = await login('guard01')
    check(
        '02 四角色登录拿到 token',
        !!emp.data?.accessToken && !!admin.data?.accessToken && !!guard.data?.accessToken && !!empB.data?.accessToken,
        emp
    )
    const T = {
        emp: emp.data.accessToken,
        empB: empB.data.accessToken,
        admin: admin.data.accessToken,
        guard: guard.data.accessToken
    }
    check(
        '03 profile 带部门与角色',
        (await api('GET', '/user/profile', { token: T.emp })).data?.departmentName === '技术部'
    )

    // ---------- WS 客户端先连（事件注册顺序是 socket.io e2e 第一坑） ----------
    const wsEvents = { appointmentNew: [], approvalResult: [], checkinRefresh: [] }
    const sEmp = wsConnect(T.emp, {
        'approval:result': p => wsEvents.approvalResult.push(p),
        'visitor:arrived': p => wsEvents.approvalResult.push({ arrived: true, ...p })
    })
    const sAdmin = wsConnect(T.admin, {
        'appointment:new': p => wsEvents.appointmentNew.push(p)
    })
    const sGuard = wsConnect(T.guard, {
        'checkin:refresh': p => wsEvents.checkinRefresh.push(p)
    })
    await sleep(1000) // 等三个连接完成握手与 join room

    console.log('===== 场景 2：预约提交与数据权限 =====')
    const created = await api('POST', '/appointments', {
        token: T.emp,
        body: {
            visitorName: '周访客',
            visitorPhone: '13900000999',
            purpose: '项目对接',
            visitStart: iso(24 * 60),
            visitEnd: iso(24 * 60 + 120)
        }
    })
    const apptId = created.data?.id
    check('04 员工提交预约', created.status < 300 && !!apptId, created)
    check(
        '05 提交触发 admins 房间推送 appointment:new',
        wsEvents.appointmentNew.some(p => p.appointmentId === apptId),
        wsEvents.appointmentNew
    )

    const listEmp = await api('GET', '/appointments', { token: T.emp })
    check(
        '06 员工看得到本部门预约',
        listEmp.data.items.some(a => a.id === apptId)
    )
    const listEmpB = await api('GET', '/appointments', { token: T.empB })
    check('07 跨部门员工看不到该预约（数据权限）', !listEmpB.data.items.some(a => a.id === apptId))
    const rbac = await api('POST', `/approvals/${apptId}/approve`, { token: T.emp })
    check('08 员工调审批接口被 RBAC 拒绝(403)', rbac.status === 403, rbac)

    console.log('===== 场景 3：审批流与状态机 =====')
    const approved = await api('POST', `/approvals/${apptId}/approve`, { token: T.admin })
    check('09 管理员审批通过', approved.status < 300 && approved.data.status === 'approved', approved)
    const reApprove = await api('POST', `/approvals/${apptId}/approve`, { token: T.admin })
    check('10 重复审批被状态机拒绝(400)', reApprove.status === 400, reApprove)
    await sleep(1500) // 等 Bull job 被消费并经 TCP 投递到通知服务
    const before = await (await fetch(NOTIFY)).json()
    check('11 审批结果经 MQ+微服务投递到通知服务', (before.approval_result ?? 0) >= 1, before)
    await sleep(500)
    check(
        '12 员工 WS 收到审批结果推送',
        wsEvents.approvalResult.some(p => p.appointmentId === apptId && p.action === 'approve'),
        wsEvents.approvalResult
    )

    console.log('===== 场景 4：二维码核销 =====')
    const qr = await api('POST', '/checkin/qrcode', { token: T.emp, body: { appointmentId: apptId } })
    check(
        '13 员工获取临时二维码',
        qr.status < 300 && !!qr.data?.token && qr.data.qrcodeDataUrl.startsWith('data:image/png'),
        qr
    )
    const guardView = await api('GET', '/appointments/checkin/pending', { token: T.guard })
    check(
        '14 门卫待核销列表包含该预约',
        guardView.data.some(a => a.id === apptId),
        guardView.data?.length
    )
    const verify = await api('POST', '/checkin/verify', { token: T.guard, body: { token: qr.data.token } })
    check('15 门卫扫码核销成功', verify.status < 300 && verify.data.appointmentId === apptId, verify)
    const verifyAgain = await api('POST', '/checkin/verify', { token: T.guard, body: { token: qr.data.token } })
    check('16 二维码一次性：二次核销失败(404)', verifyAgain.status === 404, verifyAgain)
    await sleep(500)
    check(
        '17 门卫 WS 收到核销刷新推送',
        wsEvents.checkinRefresh.some(p => p.appointmentId === apptId),
        wsEvents.checkinRefresh
    )

    console.log('===== 场景 5：定时任务（提醒 / 到期失效 / 归档） =====')
    // 提醒：approve 后 30 分钟内开始的预约会被 remindUpcoming 扫到（reminded_at 幂等）
    const soon = await api('POST', '/appointments', {
        token: T.emp,
        body: { visitorId: 1, purpose: '即将开始', visitStart: iso(20), visitEnd: iso(90) }
    })
    await api('POST', `/approvals/${soon.data.id}/approve`, { token: T.admin })
    await sleep(14000) // 等 10s 间隔的提醒 cron 跑一轮
    const mid = await (await fetch(NOTIFY)).json()
    check('18 到访提醒经定时任务+MQ 投递', (mid.visit_reminder ?? 0) >= 1, mid)

    // 到期失效：visitEnd 已过期的 pending 会被 expireAppointments 置 expired
    const stale = await api('POST', '/appointments', {
        token: T.emp,
        body: { visitorId: 1, purpose: '早已过期', visitStart: iso(-48 * 60), visitEnd: iso(-47 * 60) }
    })
    await sleep(14000) // 等失效 cron
    const staleDetail = await api('GET', `/appointments/${stale.data.id}`, { token: T.emp })
    check('19 过期预约被定时任务置为 expired', staleDetail.data?.status === 'expired', staleDetail.data?.status)

    // 归档：动态 CronJob 手动触发（visitEnd 30 天前的 expired → archived）
    const oldOne = await api('POST', '/appointments', {
        token: T.emp,
        body: { visitorId: 1, purpose: '一个多月前', visitStart: iso(-40 * 24 * 60), visitEnd: iso(-40 * 24 * 60 + 60) }
    })
    await sleep(14000) // 先等失效 cron 置 expired
    const archive = await api('POST', '/admin/tasks/archive-run', { token: T.admin })
    check('20 管理端触发动态归档任务', archive.status < 300 && archive.data.scheduled === true, archive)
    await sleep(3000)
    const oldDetail = await api('GET', `/appointments/${oldOne.data.id}`, { token: T.emp })
    check('21 30 天前的失效预约被归档', oldDetail.data?.status === 'archived', oldDetail.data?.status)

    console.log('===== 场景 6：上传与限流 =====')
    // 1x1 PNG（文件头魔术字节校验以真实字节为准）
    const png = Buffer.from(
        '89504e470d0a1a0a0000000d4948445200000001000000010806000000,1f15c4890000000d4944415478da63f8ffff3f0005fe02fea73580810000000049454e44ae426082'.replace(
            /,/g,
            ''
        ),
        'hex'
    )
    const form = new FormData()
    form.append('file', new Blob([png], { type: 'image/png' }), 'photo.png')
    const up = await fetch(BASE + '/upload/visitor-photo', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + T.emp },
        body: form
    })
    const upJson = await up.json()
    check('22 访客照片上传返回 URL', up.status < 300 && upJson.data?.url?.includes('/uploads/visitor-photos/'), upJson)
    // 假图片（文本伪装 PNG）应被魔术字节校验拒绝
    const fakeForm = new FormData()
    fakeForm.append('file', new Blob([Buffer.from('<html>not an image</html>')], { type: 'image/png' }), 'evil.png')
    const badUp = await fetch(BASE + '/upload/visitor-photo', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + T.emp },
        body: fakeForm
    })
    check('23 伪造图片被文件头校验拒绝', badUp.status === 400, badUp.status)

    // 限流：本 e2e 已提交 4 次预约（04/soon/stale/oldOne），第 5 次命中 @Throttle(4/min) → 429
    const limited = await api('POST', '/appointments', {
        token: T.emp,
        body: { visitorId: 1, purpose: '限流探测', visitStart: iso(48 * 60), visitEnd: iso(50 * 60) }
    })
    check('24 预约提交第 4 次被限流(429)', limited.status === 429, limited)

    // 收尾
    sEmp.close()
    sAdmin.close()
    sGuard.close()
    console.log(`\n结果: ${pass} 通过 / ${fail} 失败`)
    process.exit(fail ? 1 : 0)
}

main().catch(e => {
    console.error('e2e 执行出错:', e)
    process.exit(1)
})
