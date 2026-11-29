import { Injectable, UnauthorizedException } from '@nestjs/common'
import { PassportStrategy } from '@nestjs/passport'
import { ExtractJwt, Strategy } from 'passport-jwt'

/** JWT 校验策略：从 Authorization: Bearer 提取 token，验签后挂到 request.user */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
    constructor() {
        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            ignoreExpiration: false,
            secretOrKey: process.env.JWT_SECRET ?? 'visitor-gate-dev-secret'
        })
    }

    async validate(payload: { sub: number; username: string; role: string; departmentId: number | null }) {
        if (!payload?.sub) throw new UnauthorizedException()
        return payload // 成为 request.user
    }
}
