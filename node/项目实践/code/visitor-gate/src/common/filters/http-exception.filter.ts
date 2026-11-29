import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common'
import { Response } from 'express'

/**
 * 统一异常过滤器：任何抛出的异常都转成 { code, message, data: null } 格式。
 * 业务异常抛 HttpException（带 status 与 message），未预期异常统一 500 且不泄露内部细节。
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
    private readonly logger = new Logger('Exception')

    catch(exception: unknown, host: ArgumentsHost) {
        const ctx = host.switchToHttp()
        const response = ctx.getResponse<Response>()

        let status = 500
        let message = '服务器内部错误'
        if (exception instanceof HttpException) {
            status = exception.getStatus()
            const body = exception.getResponse()
            // ValidationPipe 的错误体是 { message: string[], ... } 数组，合并成一句话
            message =
                typeof body === 'string'
                    ? body
                    : Array.isArray((body as any).message)
                    ? (body as any).message.join('; ')
                    : (body as any).message ?? message
        } else {
            this.logger.error('未预期异常', exception instanceof Error ? exception.stack : String(exception))
        }

        response.status(status).json({ code: status, message, data: null })
    }
}
