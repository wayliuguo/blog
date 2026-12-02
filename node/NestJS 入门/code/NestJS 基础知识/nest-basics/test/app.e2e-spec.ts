import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';

interface ResBody {
  code: number;
  data: unknown;
  message: string;
}

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;
  const auth = { Authorization: 'Bearer demo-token' };

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    // 对齐 main.ts：全局管道只在启动入口注册，测试环境要手动补上
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('/ (GET) → 统一响应包裹的问候语', () => {
    return request(app.getHttpServer())
      .get('/')
      .set(auth)
      .expect(200)
      .expect(({ body }: { body: ResBody }) => {
        expect(body).toEqual({
          code: 0,
          data: 'Hello, NestJS!',
          message: 'success',
        });
      });
  });

  it('/users/1 (GET) → 种子用户张三', () => {
    return request(app.getHttpServer())
      .get('/users/1')
      .set(auth)
      .expect(200)
      .expect(({ body }: { body: ResBody }) => {
        expect((body.data as { username: string }).username).toBe('张三');
      });
  });

  it('/users/999 (GET) → 404', () => {
    return request(app.getHttpServer()).get('/users/999').set(auth).expect(404);
  });

  it('/users (POST) 校验失败 → 400', () => {
    return request(app.getHttpServer())
      .post('/users')
      .set(auth)
      .send({ username: 'a', email: 'bad', extra: 1 })
      .expect(400);
  });

  it('/orders/stats (GET) → 统计数据', () => {
    return request(app.getHttpServer())
      .get('/orders/stats')
      .set(auth)
      .expect(200)
      .expect(({ body }: { body: ResBody }) => {
        const data = body.data as { orders: number; users: number };
        expect(data.orders).toBe(2);
        expect(data.users).toBe(3);
      });
  });
});
