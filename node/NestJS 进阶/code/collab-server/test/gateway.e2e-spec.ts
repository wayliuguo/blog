/**
 * 全链路 e2e：createTestingModule 装载完整 AppModule，随机端口起 HTTP，
 * 再用 socket.io-client 真连 WS，验证「连接鉴权 → 进房 → 广播 → 断线」闭环。
 * 需要本机 Redis（6379，密码 redis123）。
 */
import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { io, Socket as ClientSocket } from 'socket.io-client'
import { AppModule } from '../src/app.module'
import { TokenService } from '../src/auth/auth.module'

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

describe('ChatGateway 全链路（e2e）', () => {
    let app: INestApplication
    let base: string
    let alice: ClientSocket
    let bob: ClientSocket
    let tokenOf: (userId: number, name: string) => string

    beforeAll(async () => {
        const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile()
        app = moduleRef.createNestApplication({ bufferLogs: true })
        await app.init()
        await app.listen(0, '127.0.0.1')
        const port = app.getHttpServer().address().port
        base = `http://127.0.0.1:${port}`

        const tokenService = app.get(TokenService)
        tokenOf = (userId, name) => tokenService.issue({ sub: userId, name })

        const connect = (token: string) =>
            new Promise<ClientSocket>((resolve, reject) => {
                const socket = io(base, { auth: { token } })
                socket.once('connect', () => resolve(socket))
                socket.once('authError', m => reject(new Error('authError: ' + m)))
            })
        alice = await connect(tokenOf(101, 'alice'))
        bob = await connect(tokenOf(102, 'bob'))
    })

    afterAll(async () => {
        alice?.close()
        bob?.close()
        await app.close()
    })

    it('鉴权失败会被服务端踢下线', async () => {
        const bad = io(base, { auth: { token: 'not-a-jwt' } })
        const kicked = await new Promise<unknown>(resolve => {
            bad.once('authError', resolve)
            bad.once('connect_error', () => resolve('connect_error'))
        })
        expect(kicked).toBeDefined()
        bad.close()
    })

    it('房间广播：同房间的人收到消息，且消息带发送者名字', async () => {
        bob.emit('join', { room: 'e2e-room' })
        alice.emit('join', { room: 'e2e-room' })
        await sleep(300)

        const bobGot = new Promise<Record<string, unknown>>(resolve => bob.once('message', resolve))
        alice.emit('message', { room: 'e2e-room', content: '来自单测的消息' })
        const got = await bobGot

        expect(got['content']).toBe('来自单测的消息')
        expect(got['fromName']).toBe('alice')
    })

    it('限流：窗口内刷满 8 条后再发会收到 rateLimited', async () => {
        const rateLimited = new Promise<Record<string, unknown>>(resolve => alice.once('rateLimited', resolve))
        for (let i = 0; i < 10; i++) alice.emit('message', { room: 'e2e-room', content: `压测 ${i}` })
        const payload = await rateLimited

        expect(payload['limit']).toBe(8)
    })
})
