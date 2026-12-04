import { HttpException, HttpStatus } from '@nestjs/common';
import { Observable, catchError, throwError } from 'rxjs';

// 下游微服务抛出的异常经 TCP / gRPC 传回网关时已经不是 HttpException 实例，
// 直接冒泡会变成 500。这里按原 status / message 还原，全局异常过滤器才能输出统一响应体；
// 认不出来的错误（下游没起、连接被拒）统一按 502 Bad Gateway 返回
export function toHttp<T>(source: Observable<T>): Observable<T> {
  return source.pipe(
    catchError((err: unknown) => throwError(() => normalize(err))),
  );
}

function normalize(err: unknown): HttpException {
  if (err instanceof HttpException) return err;
  const e = err as Record<string, any>;
  const payload = (e?.err ?? e) as Record<string, any>;

  const raw = payload?.message ?? e?.message ?? '下游服务调用失败';
  const message = Array.isArray(raw) ? raw.join('; ') : String(raw);

  const status = Number(payload?.status ?? payload?.statusCode ?? e?.status);
  const httpStatus =
    status >= 400 && status < 600 ? status : HttpStatus.BAD_GATEWAY;

  return new HttpException(message, httpStatus);
}
