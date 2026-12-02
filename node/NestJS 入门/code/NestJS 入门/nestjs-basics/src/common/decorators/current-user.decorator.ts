import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { JwtUser } from '../types/jwt-user.interface';

// 自定义参数装饰器：从 request.user（JWT 鉴权中间件写入的）里取当前用户
// 用法：getUser(@CurrentUser() user: JwtUser) { ... }
export const CurrentUser = createParamDecorator(
  (data: keyof JwtUser | undefined, ctx: ExecutionContext) => {
    const request = ctx
      .switchToHttp()
      .getRequest<Request & { user?: JwtUser }>();
    const user = request.user;
    // createParamDecorator 的第一个参数就是装饰器括号里传的值：
    // @CurrentUser('id') 只取 id；@CurrentUser() 不传 data 就返回整个 user
    return data ? user?.[data] : user;
  },
);
