import { Injectable } from '@nestjs/common';
import { LockedException } from './redis.errors';
import { RedisService } from './redis.service';

@Injectable()
export class RedisControllerService {
  constructor(private readonly redis: RedisService) {}

  async stringDemo() {
    const key = 'topics:string';
    await this.redis.client.set(key, 'hello nest-gateway', 'EX', 120);
    const value = await this.redis.client.get(key);
    const ttl = await this.redis.client.ttl(key);
    return { key, value, ttl };
  }

  async hashDemo() {
    const key = 'topics:hash:user:1';
    await this.redis.client.hset(key, {
      name: '张三',
      device: 'iOS',
      loginAt: String(Date.now()),
    });
    const fields = await this.redis.client.hgetall(key);
    const len = await this.redis.client.hlen(key);
    return { key, fields, fieldCount: len };
  }

  async listDemo() {
    const key = 'topics:list:pay-log';
    await this.redis.client.lpush(key, `pay-${Date.now()}`);
    const items = await this.redis.client.lrange(key, 0, 4);
    const len = await this.redis.client.llen(key);
    return { key, recent: items, total: len };
  }

  async setDemo() {
    const key = 'topics:set:online';
    await this.redis.client.sadd(key, 'user:1', 'user:2', 'user:3');
    await this.redis.client.srem(key, 'user:2');
    const members = await this.redis.client.smembers(key);
    const count = await this.redis.client.scard(key);
    return { key, members, count };
  }

  async zsetDemo() {
    const key = 'topics:zset:ranking';
    await this.redis.client.zadd(
      key,
      95,
      'product:2',
      88,
      'product:1',
      92,
      'product:3',
    );
    const top = await this.redis.client.zrevrange(key, 0, 2, 'WITHSCORES');
    return { key, top };
  }

  // 分布式锁：SET NX EX 原子加锁 + Lua 原子释放
  async lockDemo() {
    const key = 'topics:lock:demo';
    const token = `${Date.now()}-${Math.random()}`;
    const ok = await this.redis.client.set(key, token, 'EX', 10, 'NX');
    if (!ok) throw new LockedException(key);

    // 第二次加锁必然失败（锁还在），演示互斥
    const second = await this.redis.client.set(key, 'another', 'EX', 10, 'NX');

    // 用 Lua 脚本保证「判断持有者 + 删除」原子性，避免误删别人的锁
    const releaseScript = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end`;
    await this.redis.client.eval(releaseScript, 1, key, token);

    return { acquired: true, secondAttempt: second, released: true };
  }
}
