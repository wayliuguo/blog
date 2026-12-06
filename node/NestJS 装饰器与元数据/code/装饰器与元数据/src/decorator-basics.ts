/**
 * 装饰器与元数据：TypeScript 装饰器 / reflect-metadata / design:paramtypes
 *
 * 三段与文档三个小节一一对应：每段开头打印段标题，装饰器写入后立刻回读验证。
 */
import 'reflect-metadata'

const section = (title: string) => console.log(`\n=== ${title} ===`)

// ========== 1. TypeScript 装饰器 ==========

section('1. TypeScript 装饰器')

// 类装饰器：target 是类（构造函数）本身
function Controller(prefix: string): ClassDecorator {
    return (target: Function) => {
        const ctor = target as any
        ctor._prefix = prefix
        console.log(`[类装饰器] ${target.name} ← ${prefix}`)
    }
}

// 方法装饰器：target 是类的原型，descriptor 是属性描述符
function Get(path: string): MethodDecorator {
    return (target, propertyKey, _descriptor) => {
        const proto = target as any
        proto._routes ??= []
        proto._routes.push({ method: 'GET', path, handler: String(propertyKey) })
        console.log(`[方法装饰器] ${String(propertyKey)} → GET ${path}`)
    }
}

// 属性装饰器：target 也是原型，没有 descriptor
function Inject(token: string): PropertyDecorator {
    return (target, propertyKey) => {
        const proto = target as any
        proto._injects ??= []
        proto._injects.push({ propertyKey: String(propertyKey), token })
        console.log(`[属性装饰器] ${String(propertyKey)} ← ${token}`)
    }
}

// 参数装饰器：第三个参数换成参数下标，没有 descriptor
function Body(): ParameterDecorator {
    return (_target, propertyKey, parameterIndex) => {
        console.log(`[参数装饰器] ${String(propertyKey)} 第 ${parameterIndex} 个参数 ← req.body`)
    }
}

@Controller('/users')
class UserController {
    @Inject('REDIS_CLIENT')
    cache!: unknown

    @Get('/list')
    list(@Body() query: unknown) {
        return []
    }
}

// 回读：装饰器写进去的东西到底在不在
console.log('回读 UserController._prefix =', (UserController as any)._prefix)
console.log('回读原型路由表 =', JSON.stringify((UserController.prototype as any)._routes))
console.log('回读原型注入表 =', JSON.stringify((UserController.prototype as any)._injects))

// ========== 2. reflect-metadata ==========

section('2. reflect-metadata')

// 同一个类，第二种存法：元数据
const PREFIX_KEY = 'my:prefix'
Reflect.defineMetadata(PREFIX_KEY, '/users', UserController)

console.log('Reflect.getMetadata 读到 =', Reflect.getMetadata(PREFIX_KEY, UserController))
console.log('换一个 key 读到 =', Reflect.getMetadata('other:key', UserController))
console.log('Object.keys(UserController) =', Object.keys(UserController))
console.log('Reflect.getOwnMetadataKeys(UserController) =', Reflect.getOwnMetadataKeys(UserController))

// ========== 3. design:paramtypes ==========

section('3. design:paramtypes')

function Injectable(): ClassDecorator {
    return (target: Function) => {
        Reflect.defineMetadata('injectable', true, target)
    }
}

class Logger {}

@Injectable()
class UserService {
    constructor(private readonly logger: Logger) {}
}

class PlainService {
    constructor(private readonly logger: Logger) {}
}

console.log('UserService 的构造参数类型 =', Reflect.getMetadata('design:paramtypes', UserService))
console.log('PlainService 的构造参数类型 =', Reflect.getMetadata('design:paramtypes', PlainService))
console.log('UserService 是否标记可注入 =', Reflect.getMetadata('injectable', UserService))
