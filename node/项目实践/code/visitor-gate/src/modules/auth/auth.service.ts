import { Injectable, UnauthorizedException } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import * as bcrypt from 'bcryptjs'
import { User } from '../user/user.entity'

@Injectable()
export class AuthService {
    constructor(
        @InjectRepository(User)
        private readonly userRepo: Repository<User>,
        private readonly jwtService: JwtService
    ) {}

    /** 登录：查用户 → bcrypt 比对 → 签发 JWT（payload 带角色与部门，Guard 直接用） */
    async login(username: string, password: string) {
        // passwordHash 列 select: false，登录时必须显式 addSelect
        const user = await this.userRepo
            .createQueryBuilder('u')
            .addSelect('u.passwordHash')
            .where('u.username = :username', { username })
            .getOne()
        if (!user) throw new UnauthorizedException('用户名或密码错误')

        const ok = await bcrypt.compare(password, user.passwordHash)
        if (!ok) throw new UnauthorizedException('用户名或密码错误')

        const payload = {
            sub: user.id,
            username: user.username,
            role: user.role,
            departmentId: user.departmentId
        }
        return {
            accessToken: this.jwtService.sign(payload),
            user: {
                id: user.id,
                username: user.username,
                realName: user.realName,
                role: user.role,
                departmentId: user.departmentId
            }
        }
    }
}
