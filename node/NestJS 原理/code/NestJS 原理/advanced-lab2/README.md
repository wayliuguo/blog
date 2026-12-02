# advanced-lab2 —— NestJS 原理配套脚本

`node/NestJS 原理/` 两篇正文（《NestJS 源码分析》《IoC 与依赖注入原理》）引用的可运行脚本都在这里。每个脚本都不依赖 MySQL / Redis，装完依赖直接 `npm run <script>` 就能跑；正文里贴的输出就是它们的真实输出（已去掉终端颜色码）。

## 安装与运行

```bash
cd "node/NestJS 原理/code/NestJS 原理/advanced-lab2"
npm install
npm run typecheck     # tsc --noEmit，全部脚本零类型错误
```

## 脚本清单

| 命令 | 文件 | 对应篇目 · 小节 | 说明 | 耗时 |
| --- | --- | --- | --- | --- |
| `npm run 09decorators` | `src/09-decorator-basics.ts` | NestJS 源码分析 · 前置知识 | 四类装饰器签名、`reflect-metadata` API、`design:paramtypes` 生成条件 | <1s |
| `npm run 12ioc` | `src/12-ioc-di.ts` | IoC 与依赖注入原理 · 全部小节 | 真实 Nest 应用：类型注入、自定义 Token、`useExisting`、跨模块、三种作用域 | ~1s |

## 关键实测输出

### 09decorators

```
=== 1) 类装饰器 ===
注册控制器: UserController, 前缀: /users

=== 2) 方法装饰器 ===
注册路由: getUsers → GET /list

=== 3) 参数装饰器 ===
@Body() 标记在 create 的第 0 个参数上

=== 4) reflect-metadata 核心 API ===
/users
DemoController 上的普通属性 _prefix = undefined

=== 5) design:paramtypes ===
[ [class Logger] ]
没有装饰器的类 → undefined
```

最后一行是重点：**没有装饰器的类不会生成 `design:paramtypes`**，容器也就不知道要注入什么。

### 12ioc

```
=== 1) 手动 new：整条依赖网自己拼 ===
为了拿到 userController，一共 new 了 6 个对象
redis 是同一个实例（全靠人肉传同一个变量）：true

=== 2) 容器按类型注入：UserController 从没 new 过 UserService ===
app.get(UserController).userService instanceof UserService = true

=== 3) 自定义 Token ===
useExisting 起的别名与本体同源：true

=== 4) 作用域：同一个接口连请求两次，看 seq 变化 ===
  第一次 /scope -> 200 {"default":[1,1],"request":[1,1],"transient":[1,2]}
  第二次 /scope -> 200 {"default":[1,1],"request":[2,2],"transient":[3,4]}
```

## 依赖

运行期：`@nestjs/common`、`@nestjs/core`、`reflect-metadata`、`rxjs`。开发期：`typescript`、`ts-node`、`@types/node`。
