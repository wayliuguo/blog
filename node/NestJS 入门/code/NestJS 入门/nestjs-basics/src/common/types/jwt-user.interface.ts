// 鉴权后写到 request.user 上的用户信息：装饰器与 Guard 共用同一份类型
export interface JwtUser {
    id: number
    username: string
    roles: string[]
}
