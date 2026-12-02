import { Inject, Injectable } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';

// @nestjs/cache-manager 的 Cache 是统一门面：底层换成 Redis/内存都不用改业务代码
@Injectable()
export class CacheDemoService {
  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  // 模拟一次慢查询（2 秒），第一次走真实逻辑，之后命中缓存
  async slowReport(): Promise<{
    report: string;
    elapsedMs: number;
    cached: boolean;
  }> {
    const start = Date.now();
    const cached = await this.cache.get<string>('topics:slow-report');
    if (cached) {
      return { report: cached, elapsedMs: Date.now() - start, cached: true };
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
    const report = `数据报表 @ ${new Date().toISOString()}`;
    await this.cache.set('topics:slow-report', report, 15000);
    return { report, elapsedMs: Date.now() - start, cached: false };
  }

  async delReport() {
    await this.cache.del('topics:slow-report');
    return { deleted: 'topics:slow-report' };
  }
}
