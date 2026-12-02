import { Controller, Get } from '@nestjs/common';

@Controller()
export class AppController {
  @Get()
  index() {
    return { app: 'nest-topics', ts: new Date().toISOString() };
  }
}
