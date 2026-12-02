import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigModule } from '../../config/config.module';
import { RedisModule } from './redis.module';
import { RedisService } from './redis.service';

@Module({ imports: [ConfigModule, RedisModule.forRoot()] })
class RedisDemoModule {}

async function run() {
  const app = await NestFactory.createApplicationContext(RedisDemoModule);
  const redis = app.get(RedisService);

  console.log('=== 1) ping ===');
  console.log(await redis.ping());

  console.log('=== 2) 缓存写入与读取 ===');
  await redis.set('demo:user:1', { id: 1, username: '张三' }, 60);
  console.log(await redis.get('demo:user:1'));

  console.log('=== 3) 分布式锁 ===');
  const token = await redis.lock('demo:job', 10);
  console.log('拿到锁：', Boolean(token));
  if (token) console.log('释放锁：', await redis.unlock('demo:job', token));

  await app.close();
}

run();
