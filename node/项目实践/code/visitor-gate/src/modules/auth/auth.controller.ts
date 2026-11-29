import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import { AuthService } from './auth.service'
import { LoginDto } from './dto/login.dto'
import { Public } from '../../common/decorators/public.decorator'

@ApiTags('认证')
@Controller('auth')
export class AuthController {
    constructor(private readonly authService: AuthService) {}

    /** 登录：校验密码，签发 access token（公开接口） */
    @Public()
    @Post('login')
    @HttpCode(200)
    login(@Body() dto: LoginDto) {
        return this.authService.login(dto.username, dto.password)
    }

    /** 登出：无状态 JWT 的登出只在前端删 token，这里保留接口做语义收口 */
    @Post('logout')
    @HttpCode(200)
    logout(@Req() req: { headers: { authorization?: string } }) {
        return { done: true, note: (req.headers.authorization ?? '').slice(0, 7) }
    }
}
