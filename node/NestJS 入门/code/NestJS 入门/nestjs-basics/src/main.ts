import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { AuthGuard } from './common/guards/auth.guard';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TimingInterceptor } from './common/interceptors/timing.interceptor';
import type { NextFunction, Request, Response } from 'express';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Powered-By', 'nestjs-basics');
    next();
  });

  app.useGlobalGuards(new AuthGuard());
  app.useGlobalInterceptors(new TimingInterceptor());
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      disableErrorMessages: false,
    }),
  );

  app.enableShutdownHooks();
  const port = config.get<number>('app.port') ?? 3000;
  await app.listen(port);
  console.log(`nestjs-basics 运行在 http://localhost:${port}`);
}

bootstrap();
