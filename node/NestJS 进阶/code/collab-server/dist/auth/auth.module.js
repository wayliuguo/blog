'use strict'
var __decorate =
    (this && this.__decorate) ||
    function (decorators, target, key, desc) {
        var c = arguments.length,
            r = c < 3 ? target : desc === null ? (desc = Object.getOwnPropertyDescriptor(target, key)) : desc,
            d
        if (typeof Reflect === 'object' && typeof Reflect.decorate === 'function')
            r = Reflect.decorate(decorators, target, key, desc)
        else
            for (var i = decorators.length - 1; i >= 0; i--)
                if ((d = decorators[i])) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r
        return c > 3 && r && Object.defineProperty(target, key, r), r
    }
var __metadata =
    (this && this.__metadata) ||
    function (k, v) {
        if (typeof Reflect === 'object' && typeof Reflect.metadata === 'function') return Reflect.metadata(k, v)
    }
var __param =
    (this && this.__param) ||
    function (paramIndex, decorator) {
        return function (target, key) {
            decorator(target, key, paramIndex)
        }
    }
Object.defineProperty(exports, '__esModule', { value: true })
exports.AuthModule = exports.AuthController = exports.IssueTokenDto = exports.TokenService = exports.JWT_SECRET = void 0
const common_1 = require('@nestjs/common')
const jwt_1 = require('@nestjs/jwt')
const class_validator_1 = require('class-validator')
exports.JWT_SECRET = 'collab-lab-secret'
/**
 * WS 连接鉴权与 HTTP 接口共用同一个签发/验签入口。
 * 真实项目里 issue() 由登录接口调用；本工程为方便 e2e 直接暴露了签发口。
 */
let TokenService = class TokenService {
    constructor(jwtService) {
        this.jwtService = jwtService
    }
    issue(payload) {
        return this.jwtService.sign(payload)
    }
    verify(token) {
        return this.jwtService.verify(token)
    }
}
exports.TokenService = TokenService
exports.TokenService = TokenService = __decorate(
    [(0, common_1.Injectable)(), __metadata('design:paramtypes', [jwt_1.JwtService])],
    TokenService
)
class IssueTokenDto {}
exports.IssueTokenDto = IssueTokenDto
__decorate(
    [(0, class_validator_1.IsNumber)(), __metadata('design:type', Number)],
    IssueTokenDto.prototype,
    'userId',
    void 0
)
__decorate(
    [(0, class_validator_1.IsString)(), (0, class_validator_1.MaxLength)(32), __metadata('design:type', String)],
    IssueTokenDto.prototype,
    'name',
    void 0
)
let AuthController = class AuthController {
    constructor(tokenService) {
        this.tokenService = tokenService
    }
    /** e2e 与调试用：真实项目里等价物是 POST /auth/login */
    issue(dto) {
        return { token: this.tokenService.issue({ sub: dto.userId, name: dto.name }) }
    }
}
exports.AuthController = AuthController
__decorate(
    [
        (0, common_1.Post)('token'),
        __param(0, (0, common_1.Body)()),
        __metadata('design:type', Function),
        __metadata('design:paramtypes', [IssueTokenDto]),
        __metadata('design:returntype', void 0)
    ],
    AuthController.prototype,
    'issue',
    null
)
exports.AuthController = AuthController = __decorate(
    [(0, common_1.Controller)('auth'), __metadata('design:paramtypes', [TokenService])],
    AuthController
)
let AuthModule = class AuthModule {}
exports.AuthModule = AuthModule
exports.AuthModule = AuthModule = __decorate(
    [
        (0, common_1.Module)({
            imports: [jwt_1.JwtModule.register({ secret: exports.JWT_SECRET })],
            controllers: [AuthController],
            providers: [TokenService],
            exports: [TokenService]
        })
    ],
    AuthModule
)
