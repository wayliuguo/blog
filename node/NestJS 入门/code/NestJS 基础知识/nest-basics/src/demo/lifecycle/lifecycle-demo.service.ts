import {
  Injectable,
  OnApplicationBootstrap,
  OnApplicationShutdown,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';

// 生命周期钩子演示：注册进 AppModule 后，随应用的创建与销毁依次触发
@Injectable()
export class LifecycleDemoService
  implements
    OnModuleInit,
    OnApplicationBootstrap,
    OnModuleDestroy,
    OnApplicationShutdown
{
  onModuleInit(): void {
    console.log('[lifecycle] onModuleInit：依赖注入完成，模块已就绪');
  }

  onApplicationBootstrap(): void {
    console.log(
      '[lifecycle] onApplicationBootstrap：所有模块初始化完，应用即将开始监听',
    );
  }

  onModuleDestroy(): void {
    console.log('[lifecycle] onModuleDestroy：收到关闭信号，逐模块释放资源');
  }

  onApplicationShutdown(signal?: string): void {
    console.log(
      `[lifecycle] onApplicationShutdown：进程即将退出（signal=${
        signal ?? 'app.close()'
      }）`,
    );
  }
}
