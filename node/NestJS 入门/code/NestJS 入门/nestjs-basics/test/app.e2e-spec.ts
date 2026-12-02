import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

// 统一响应体外壳，避免在断言里直接访问 any
interface ResBody {
  code: number;
  data?: unknown;
  message?: string;
}

// e2e：从 AppModule 起一个真实应用（不监听端口），用 HTTP 断言整条请求链
describe('AppModule (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET / 无 Authorization → 403，被全局 AuthGuard 拦下', async () => {
    const res = await request(app.getHttpServer()).get('/');
    expect(res.status).toBe(403);
  });

  it('GET / 带 Authorization → 200，响应被 TransformInterceptor 统一包装', async () => {
    const res = await request(app.getHttpServer())
      .get('/')
      .set('Authorization', 'Bearer demo-token');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ code: 0, message: 'success' });
  });

  it('GET /users/1 → 200，返回真实 MySQL 用户并写 X-Cache 头', async () => {
    const res = await request(app.getHttpServer())
      .get('/users/1')
      .set('Authorization', 'Bearer demo-token');
    expect(res.status).toBe(200);
    expect((res.body as ResBody).data).toMatchObject({
      id: '1',
      username: '张三',
      email: 'zhangsan@example.com',
    });
    expect(res.headers['x-cache']).toBeDefined();
  });

  it('GET /users/abc → 400，ParseIdPipe 拦住非法 ID', async () => {
    const res = await request(app.getHttpServer())
      .get('/users/abc')
      .set('Authorization', 'Bearer demo-token');
    expect(res.status).toBe(400);
    expect((res.body as ResBody).message).toBe('ID 必须是正整数');
  });

  it('GET /users/999 → 404，Service 抛 NotFoundException 被全局 Filter 转成标准错误体', async () => {
    const res = await request(app.getHttpServer())
      .get('/users/999')
      .set('Authorization', 'Bearer demo-token');
    expect(res.status).toBe(404);
    expect((res.body as ResBody).code).toBe(404);
  });
});
