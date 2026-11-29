import { Body, Controller, Injectable, Module, Post } from '@nestjs/common'
import { JwtModule, JwtService } from '@nestjs/jwt'
import { IsNumber, IsString, MaxLength } from 'class-validator'

export const JWT_SECRET = 'collab-lab-secret'

export interface TokenPayload {
    sub: number
    name: string
}

/**
 * WS 连接鉴权与 HTTP 接口共用同一个签发/验签入口。
 * 真实项目里 issue() 由登录接口调用；本工程为方便 e2e 直接暴露了签发口。
 */
@Injectable()
export class TokenService {
    constructor(private readonly jwtService: JwtService) {}

    issue(payload: TokenPayload): string {
        return this.jwtService.sign(payload)
    }

    verify(token: string): TokenPayload {
        return this.jwtService.verify<TokenPayload>(token)
    }
}

export class IssueTokenDto {
    @IsNumber()
    userId: number

    @IsString()
    @MaxLength(32)
    name: string
}

@Controller('auth')
export class AuthController {
    constructor(private readonly tokenService: TokenService) {}

    /** e2e 与调试用：真实项目里等价物是 POST /auth/login */
    @Post('token')
    issue(@Body() dto: IssueTokenDto) {
        return { token: this.tokenService.issue({ sub: dto.userId, name: dto.name }) }
    }
}

@Module({
    imports: [JwtModule.register({ secret: JWT_SECRET })],
    controllers: [AuthController],
    providers: [TokenService],
    exports: [TokenService]
})
export class AuthModule {}
