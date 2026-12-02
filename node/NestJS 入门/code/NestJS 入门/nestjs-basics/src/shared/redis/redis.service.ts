import { Inject, Injectable, OnApplicationShutdown } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import Redis from 'ioredis';
import { REDIS_CLIENT } from './redis.constants';

const releaseScript = `
  if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('del', KEYS[1])
  else
    return 0
  end
`;

export interface CacheResult<T> {
  data: T | null;
  hit: boolean;
}

@Injectable()
export class RedisService implements OnApplicationShutdown {
  constructor(@Inject(REDIS_CLIENT) private readonly client: Redis) {}

  async ping(): Promise<string> {
    return this.client.ping();
  }

  async get<T>(key: string): Promise<T | null> {
    const raw = await this.client.get(key);
    return raw === null ? null : (JSON.parse(raw) as T);
  }

  async set<T>(key: string, value: T, ttl = 60): Promise<void> {
    await this.client.set(key, JSON.stringify(value), 'EX', ttl);
  }

  async del(...keys: string[]): Promise<void> {
    if (keys.length) await this.client.del(...keys);
  }

  async delByPrefix(prefix: string): Promise<void> {
    const keys = await this.client.keys(
      `${this.client.options.keyPrefix || ''}${prefix}*`,
    );
    const stripped = keys.map((key) =>
      key.slice((this.client.options.keyPrefix || '').length),
    );
    if (stripped.length) await this.client.del(...stripped);
  }

  async getOrLoad<T>(
    key: string,
    ttl: number,
    loader: () => Promise<T | null>,
  ): Promise<CacheResult<T>> {
    const cached = await this.get<T>(key);
    if (cached !== null) return { data: cached, hit: true };
    const data = await loader();
    if (data !== null) await this.set(key, data, ttl);
    return { data, hit: false };
  }

  async lock(key: string, ttl = 10): Promise<string | null> {
    const token = randomUUID();
    const ok = await this.client.set(`lock:${key}`, token, 'EX', ttl, 'NX');
    return ok === 'OK' ? token : null;
  }

  async unlock(key: string, token: string): Promise<boolean> {
    const result = await this.client.eval(
      releaseScript,
      1,
      `lock:${key}`,
      token,
    );
    return Number(result) === 1;
  }

  async slidingWindow(
    key: string,
    limit: number,
    windowSeconds: number,
  ): Promise<boolean> {
    const now = Date.now();
    const zkey = `limit:${key}`;
    const member = `${now}-${randomUUID()}`;
    await this.client.zadd(zkey, now, member);
    await this.client.zremrangebyscore(zkey, 0, now - windowSeconds * 1000);
    await this.client.expire(zkey, windowSeconds);
    if ((await this.client.zcard(zkey)) <= limit) return true;
    await this.client.zrem(zkey, member);
    return false;
  }

  onApplicationShutdown(): void {
    this.client.quit().catch(() => undefined);
  }
}
