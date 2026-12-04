import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

// ioredis 单例：全项目共用一个连接池，模块销毁时优雅退出
@Injectable()
export class RedisService implements OnModuleDestroy {
  readonly client: Redis;

  constructor(
    @Inject('REDIS_CLIENT') client: Redis,
    private readonly config: ConfigService,
  ) {
    this.client = client;
    this.config = config; // 保留引用便于文档展示配置来源
  }

  async onModuleDestroy() {
    await this.client.quit();
  }
}
