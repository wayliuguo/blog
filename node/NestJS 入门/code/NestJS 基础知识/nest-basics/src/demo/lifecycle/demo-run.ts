// 生命周期钩子的确定性演示：起 app → 观察 onModuleInit → app.close() → 观察 destroy 链
// 运行：npm run lifecycle
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../app.module';

async function bootstrap() {
  console.log(
    '--- NestFactory.create 开始（容器构建中，之后才会触发各模块的 onModuleInit）---',
  );
  const app = await NestFactory.create(AppModule, { logger: false });
  await app.listen(3000);
  console.log('--- 应用已监听 3000 ---');

  // 优雅关闭：触发 onModuleDestroy → onApplicationShutdown（SIGTERM 场景下由 enableShutdownHooks 接管）
  await app.close();
  console.log('--- app.close() 完成，进程正常退出 ---');
}

bootstrap();
