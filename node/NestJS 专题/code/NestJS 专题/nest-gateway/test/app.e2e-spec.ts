import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { HttpExceptionFilter } from './../src/common/filters/http-exception.filter';
import { TransformInterceptor } from './../src/common/interceptors/transform.interceptor';
import { AppModule } from './../src/app.module';

describe('nest-gateway (e2e)', () => {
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
    expect(body.app).toBe('nest-gateway');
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

  it('/products CRUD 闭环：增 → 查 → 改 → 删', async () => {
    const created = await request(app.getHttpServer())
      .post('/products')
      .send({ name: 'e2e 测试商品', price: 66.6, stock: 7 })
      .expect(201);
    const id = (created.body as { data: { id: number; price: string } }).data
      .id;
    expect(created.body.data.price).toBe('66.60');

    const updated = await request(app.getHttpServer())
      .patch(`/products/${id}`)
      .send({ stock: 99 })
      .expect(200);
    expect((updated.body as { data: { stock: number } }).data.stock).toBe(99);

    await request(app.getHttpServer()).delete(`/products/${id}`).expect(200);
    await request(app.getHttpServer()).get(`/products/${id}`).expect(404);
  });

  it('/products/search (GET) 关键词筛选 + 分页', async () => {
    const res = await request(app.getHttpServer())
      .get('/products/search?keyword=%E9%BC%A0%E6%A0%87&page=1&size=5')
      .expect(200);
    const body = res.body as {
      data: { items: { name: string }[]; total: number };
    };
    expect(body.data.total).toBeGreaterThanOrEqual(1);
    expect(body.data.items[0].name).toContain('鼠标');
  });

  it('/products/agg (GET) QueryBuilder 聚合', async () => {
    const res = await request(app.getHttpServer())
      .get('/products/agg')
      .expect(200);
    const body = res.body as {
      data: { productCount: string; totalStock: string; avgPrice: string };
    };
    expect(Number(body.data.productCount)).toBeGreaterThanOrEqual(3);
    expect(Number(body.data.totalStock)).toBeGreaterThan(0);
  });

  it('/orders/queryrunner 下单成功 + 库存不足回滚', async () => {
    // 两个场景都自带造数：DTO 限购单笔最多 10 件，造一个库存 2 的商品，
    // 买 1 件成功、买 3 件必然触发库存不足 → 事务回滚；用户名带时间戳避免历史数据干扰
    const seeded = await request(app.getHttpServer())
      .post('/products')
      .send({ name: 'e2e 低库存商品', price: 1.5, stock: 2 })
      .expect(201);
    const productId = (seeded.body as { data: { id: number } }).data.id;
    const userName = `qr-user-${Date.now()}`;

    const created = await request(app.getHttpServer())
      .post('/orders/queryrunner')
      .send({ userName, productId, quantity: 1 })
      .expect(201);
    expect((created.body as { data: { status: number } }).data.status).toBe(0);

    const conflict = await request(app.getHttpServer())
      .post('/orders/queryrunner')
      .send({ userName, productId, quantity: 3 })
      .expect(409);
    expect((conflict.body as { message: string }).message).toContain(
      '库存不足',
    );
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
