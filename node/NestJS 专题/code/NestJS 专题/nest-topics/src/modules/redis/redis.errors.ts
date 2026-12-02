import { HttpException } from '@nestjs/common';

export class LockedException extends HttpException {
  constructor(key: string) {
    super({ code: 423, message: `资源被锁定: ${key}` }, 423);
  }
}
