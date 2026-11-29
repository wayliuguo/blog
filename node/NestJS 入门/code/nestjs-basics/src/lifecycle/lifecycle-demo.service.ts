import { Injectable, OnApplicationShutdown, OnModuleDestroy, OnModuleInit } from '@nestjs/common'

// 生命周期钩子演示：注册进 AppModule 后，启动/关闭时看 console 就能观察钩子顺序
@Injectable()
export class LifecycleDemoService implements OnModuleInit, OnModuleDestroy, OnApplicationShutdown {
    private readonly createdAt = new Date().toISOString()

    // 容器实例化本服务后立即调用（每个 provider 一次，按依赖拓扑序）
    onModuleInit() {
        console.log(`[lifecycle] onModuleInit —— LifecycleDemoService 已就绪 (创建于 ${this.createdAt})`)
    }

    // app.close() 或收到终止信号（需 main.ts 里 app.enableShutdownHooks()）时调用
    onModuleDestroy() {
        console.log('[lifecycle] onModuleDestroy —— 应用开始关闭')
    }

    // 进程真正退出前的最后一站：关闭数据库连接池、Redis、消息队列消费者等
    onApplicationShutdown(signal?: string) {
        console.log(`[lifecycle] onApplicationShutdown —— 收到信号 ${signal}，清理资源`)
    }
}
