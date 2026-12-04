import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/app.module';

describe('nest-order-service (e2e)', () => {
  let moduleRef: TestingModule;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  it('AppModule 可编译', () => {
    expect(moduleRef).toBeDefined();
  });
});
