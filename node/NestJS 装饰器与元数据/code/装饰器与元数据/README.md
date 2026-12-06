# 装饰器与元数据配套代码

`node/NestJS 装饰器与元数据/装饰器与元数据.md` 引用的可运行脚本，三段示例都不依赖 MySQL / Redis，装完依赖直接跑。

## 安装与运行

```bash
cd "node/NestJS 装饰器与元数据/code/装饰器与元数据"
npm install
npm start           # 运行三段示例
npm run typecheck   # tsc --noEmit，零类型错误
```

## 脚本清单

| 命令 | 文件 | 对应小节 | 说明 | 耗时 |
| --- | --- | --- | --- | --- |
| `npm start` | `src/decorator-basics.ts` | TypeScript 装饰器 / reflect-metadata / design:paramtypes | 四类装饰器签名与执行顺序、元数据隔离存取、构造参数类型反射 | <1s |

脚本按三个小节分段打印，每段开头输出一行 `=== N. 小节名 ===`；装饰器写入后立刻回读验证，不靠"应该写进去了"。

## 实测输出

```
=== 1. TypeScript 装饰器 ===
[属性装饰器] cache ← REDIS_CLIENT
[参数装饰器] list 第 0 个参数 ← req.body
[方法装饰器] list → GET /list
[类装饰器] UserController ← /users
回读 UserController._prefix = /users
回读原型路由表 = [{"method":"GET","path":"/list","handler":"list"}]
回读原型注入表 = [{"propertyKey":"cache","token":"REDIS_CLIENT"}]

=== 2. reflect-metadata ===
Reflect.getMetadata 读到 = /users
换一个 key 读到 = undefined
Object.keys(UserController) = [ '_prefix' ]
Reflect.getOwnMetadataKeys(UserController) = [ 'my:prefix' ]

=== 3. design:paramtypes ===
UserService 的构造参数类型 = [ [class Logger] ]
PlainService 的构造参数类型 = undefined
UserService 是否标记可注入 = true
```

第一段四行日志的顺序是 **属性 → 参数 → 方法 → 类**，不是代码书写顺序，这是 TypeScript 的应用顺序。第三段两个类的构造函数完全相同，`UserService` 因为带 `@Injectable()` 才有 `design:paramtypes`，`PlainService` 是 `undefined`——这就是 Provider 必须写 `@Injectable()` 的原因。

## 依赖

运行期：`reflect-metadata`。开发期：`typescript`、`ts-node`、`@types/node`。
