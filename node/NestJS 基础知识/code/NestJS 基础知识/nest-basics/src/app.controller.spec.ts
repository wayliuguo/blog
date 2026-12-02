import { Test } from '@nestjs/testing';
import { AppController } from './app.controller';
import { GreetingService } from './demo/greeting/greeting.service';
import { CacheService } from './shared/cache/cache.service';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        { provide: 'GREETING', useClass: GreetingService },
        { provide: 'APP_META', useValue: { env: 'test', port: 3000 } },
        {
          provide: CacheService,
          useValue: { describe: () => 'in-memory cache, ttl=60s, size=0' },
        },
      ],
    }).compile();

    appController = moduleRef.get<AppController>(AppController);
  });

  describe('getHello', () => {
    it('返回问候语', () => {
      expect(appController.getHello()).toBe('Hello, NestJS!');
    });
  });

  describe('health', () => {
    it('返回健康状态与缓存描述', () => {
      expect(appController.health()).toEqual({
        status: 'ok',
        meta: { env: 'test', port: 3000 },
        cache: 'in-memory cache, ttl=60s, size=0',
      });
    });
  });
});
