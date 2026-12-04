import { Module } from '@nestjs/common';
import { CacheProxyController } from './cache.controller';

@Module({
  controllers: [CacheProxyController],
})
export class CacheModule {}
