import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { HttpExceptionFilter } from './../src/common/filters/http-exception.filter';
import { TransformInterceptor } from './../src/common/interceptors/transform.interceptor';
import { AppModule } from './../src/app.module';

describe('nest-topics (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalInterceptors(new TransformInterceptor());
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('/ (GET) 返回应用名', async () => {
    const res = await request(app.getHttpServer()).get('/').expect(200);
    const body = (res.body as { data: { app: string } }).data;
    expect(body.app).toBe('nest-topics');
  });

  it('/products (GET) 返回种子商品列表', async () => {
    const res = await request(app.getHttpServer()).get('/products').expect(200);
    const body = (res.body as { data: unknown[] }).data;
    expect(Array.isArray(body)).toBe(true);
    expect(body.length).toBeGreaterThanOrEqual(3);
  });

  it('/products/9999 (GET) 404', async () => {
    await request(app.getHttpServer()).get('/products/9999').expect(404);
  });

  it('/orders 参数校验 400（数量超上限）', async () => {
    const res = await request(app.getHttpServer())
      .post('/orders')
      .send({ userName: '张三', productId: 1, quantity: 99 })
      .expect(400);
    const body = res.body as { message: string[] };
    expect(body.message).toContain('单笔最多 10 件');
  });

  it('/orders 下单 → 查询 → 缓存命中', async () => {
    const created = await request(app.getHttpServer())
      .post('/orders')
      .send({ userName: 'e2e-user', productId: 2, quantity: 1 })
      .expect(201);
    const createdBody = created.body as {
      data: { id: number; status: number };
    };
    expect(createdBody.data.status).toBe(0);

    const first = await request(app.getHttpServer())
      .get(`/orders/${createdBody.data.id}`)
      .expect(200);
    const firstBody = first.body as { data: { cacheHit: boolean } };
    expect(firstBody.data.cacheHit).toBe(false);

    const second = await request(app.getHttpServer())
      .get(`/orders/${createdBody.data.id}`)
      .expect(200);
    const secondBody = second.body as { data: { cacheHit: boolean } };
    expect(secondBody.data.cacheHit).toBe(true);
  });

  it('/redis/lock (POST) 获取锁成功', async () => {
    const res = await request(app.getHttpServer())
      .post('/redis/lock')
      .expect(201);
    const body = res.body as {
      data: { acquired: boolean; secondAttempt: boolean };
    };
    expect(body.data.acquired).toBe(true);
    expect(body.data.secondAttempt).toBeNull();
  });

  it('/auth/login → /auth/me 鉴权闭环', async () => {
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        userName: 'zhangsan',
        password: '123456',
        deviceId: 'e2e-device',
      })
      .expect(200);
    const loginBody = login.body as { data: { accessToken: string } };
    expect(loginBody.data.accessToken).toBeDefined();

    const me = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${loginBody.data.accessToken}`)
      .expect(200);
    const meBody = me.body as { data: { userId: string } };
    expect(meBody.data.userId).toBe('1001');
  });
});
