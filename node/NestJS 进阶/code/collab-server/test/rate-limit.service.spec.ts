import { RateLimitService } from '../src/ratelimit/rate-limit.service'
import { RedisService } from '../src/redis/redis.module'

describe('RateLimitService（固定窗口，直连本机 Redis）', () => {
    const redis = new RedisService()
    const service = new RateLimitService(redis)
    const key = `jest-${Date.now()}`

    afterAll(async () => {
        await redis.raw.quit()
    })

    it('窗口内前 N 次放行，第 N+1 次拒绝', async () => {
        const results = []
        for (let i = 0; i < 5; i++) {
            results.push(await service.consume(key, 3, 60_000))
        }

        expect(results.slice(0, 3).every(r => r.allowed)).toBe(true)
        expect(results[3].allowed).toBe(false)
        expect(results[4].allowed).toBe(false)
        expect(results[0].remaining).toBe(2)
        expect(results[2].remaining).toBe(0)
    })

    it('不同 key 的窗口互不影响', async () => {
        const r = await service.consume(`${key}-other`, 1, 60_000)
        expect(r.allowed).toBe(true)
    })

    it('resetMs 指向窗口结束时间', async () => {
        const r = await service.consume(`${key}-reset`, 1, 5_000)
        expect(r.resetMs).toBeGreaterThan(0)
        expect(r.resetMs).toBeLessThanOrEqual(5_000)
    })
})
