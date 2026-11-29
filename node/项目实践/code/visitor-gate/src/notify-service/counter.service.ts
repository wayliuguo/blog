import { Injectable, Module } from '@nestjs/common'

/** 通知计数：e2e 用 /notify/sent 查询投递量 */
@Injectable()
export class CounterService {
    private counts = new Map<string, number>()

    increase(type: string) {
        this.counts.set(type, (this.counts.get(type) ?? 0) + 1)
    }

    all() {
        return Object.fromEntries(this.counts)
    }
}

@Module({
    providers: [CounterService],
    exports: [CounterService]
})
export class CounterModule {}
