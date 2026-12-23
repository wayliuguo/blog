# 面试题 · TS

## 一、基础与类型系统

### 1. TypeScript 和 JavaScript 的区别？项目里为什么要引入 TS？

- 引入 TS 的实际价值
  - **重构安全网**：改一个字段类型，所有受影响的调用点编译期标红，不用人肉全局搜索
  - **类型即文档/契约**：函数签名就是最准的文档（永远不过期）；前后端、模块间的接口约定显式化
  - **IDE 体验**：补全、跳转、重构全靠类型信息，大型项目开发效率的真正来源
- TS 代价
  - 学习成本：要熟悉TS语法
  - 开发成本：要写类型

### 2. TS 有哪些类型？

- **基础类型（JS 原生对应）**：string、number、boolean、null、undefined、bigint、symbol——JS 七种原始值的类型标注
- **TS 新增的特殊类型**：
  - `any`：关闭检查；`unknown`：安全的 any（先收窄才能用）
  - `void` / `never`：无返回值 / 不可能到达的分支
  - 字面量类型：`type Dir = 'up' | 'down'`——具体的值也能当类型
- **组合类型**：
  - 联合 `A | B`、交叉 `A & B`
  - 数组 `T[]`、元组 `[string, number]`
  - 对象形状：interface / type
- **函数类型**：`(a: string) => void`——参数和返回值都标类型
- **类型运算（进阶）**：泛型 `<T>`、条件类型、映射类型、模板字面量类型——不是新的「值类型」，是在类型层面做计算

### 3. type 与 interface 的区别？怎么选？

- interface 只能描述对象形状、类， type可以描述一切类型
- interface 支持声明合并，适合定义实体模型、对外暴露接口，方便别人扩展
- type 是类型别名，支持联合、交叉、元组等任意类型，不能自动合并

```
// 合并
interface User {
  id: number
}
interface User {
  name: string
}
// 自动合并等价于
interface User {
  id: number
  name: string
}
// extends 扩展
interface User { id: number }
interface UserInfo extends User { name: string }

// type 扩展
type User = { id: number }
type UserInfo = User & { name: string }
```

### 4. any、unknown、never、void 的区别？

- `any`：**关闭类型检查**，放弃 TS 保护
- `unknown`：**未知类型**，必须先收窄才能使用，安全的 any
  - 任何类型都可以赋值给 unkonw
  - unknown 不能赋值给出any、unknown 以外的类型
- `never`：**不可能存在的值**，代表分支永远不会走到、没有返回值
- `void`：**没有返回值**（函数不 return /return undefined）

```
// unknown
let u: unknown
u = 123
u = 'abc'
// 类型收窄
// u.toUpperCase() // ❌ 直接使用报错
if (typeof u === 'string') {
  u.toUpperCase() // ✅ 收窄后，TS知道是string
}
let x: string = u // ❌ 报错

// never
type Status = 'ok' | 'fail'
function handle(s: Status) {
  switch(s) {
    case 'ok': break
    case 'fail': break
    default: const _exhaustiveCheck: never = s // 兜底，如果新增枚举没处理，TS报错
  }
}

// void
function fn(): void {
  console.log('hi')
  // return; // 等价 return undefined
}
```

### 5. 类型注解与类型推断分别是什么？字面量类型有什么用？

- 区分

  - 类型注解：主动显示把类型写出来，告诉TS这个变量是什么类型

  - 类型推断：TS 自动根据赋值、上下文，自己推导出类型，不用你手写注解

  - 字面量类型：精确到某一个固定值本身，主要和联合类型一起用，枚举enum 的平替，配合as const 把对象/数组推成字面量，锁住常量

- 使用策略：能推断就不写注解

- 代码解析

  ```
  // 类型注解
  const name: string = "zhang"
  const age: number = 18
  function add(a: number, b: number): number {
    return a + b
  }
  
  // 类型推断
  const name = "zhang" // TS自动推断 name: string，等价于 const name: string = "zhang"
  const arr = [1,2,3] // 推断为 number[]
  
  // 字面量类型
  type Status = "success" | "fail" | "pending"
  function setStatus(s: Status) {}
  // 配合 as const
  const methods = ['GET', 'POST'] as const // readonly ["GET", "POST"]
  type Method = typeof methods[number]
  ```

### 6. 枚举（enum）的坑？还该用吗？

- 坑

  - 数字枚举可以接收任意 number，类型校验失效
  - 存在运行时代码，不是纯类型
  
  ```
  enum Status {
    Success = 1,
    Fail = 2
  }
  console.log(Status[1]) // "Success" ✅ 反向查找
  const s: Status = 999; // ✅ TS不报错！数字枚举允许任意number赋值
  // 编译后JS
  var Status;
  (function (Status) {
      Status[Status["Success"] = 1] = "Success";
      Status[Status["Fail"] = 2] = "Fail";
  })(Status || (Status = {}));
  ```
  
- 优先使用 as const + 字面量联合

  ```
  const Status = {
    Success: "success",
    Fail: "fail"
  } as const
  type Status = typeof Status[keyof typeof Status]
  // type Status = "success" | "fail"
  ```

### 7. 联合类型与交叉类型的行为差异？

- 差异

  - **联合类型 `A | B`：满足 A 或者 B 其一即可（或关系）**，取值是两者的**并集**

  - **交叉类型 `A & B`：必须同时满足 A 和 B（且关系）**，取值是两者的**交集**，冲突会得到**never**

- 代码示意

  ```
  // 联合类型-原始类型
  type Status = 'success' | 'fail'
  let s: Status
  s = 'success' // ✅
  s = 'fail'    // ✅
  s = 'xxx'     // ❌
  // 联合类型-对象
  type A = { a: number }
  type B = { b: string }
  type U = A | B
  const u1: U = { a: 1 }        // ✅
  const u2: U = { b: 'hi' }     // ✅
  const u3: U = { a:1, b:'hi' } // ✅ 
  
  // 交叉类型-对象，原始类型会冲突，得到never
  type A = { a: number }
  type B = { b: string }
  type I = A & B
  const i: I = { a:1, b:'hi' } // ✅ 必须同时具备所有属性
  const i2: I = { a:1 }        // ❌ 缺少b
  ```

## 二、泛型与类型体操

### 8. 泛型解决什么问题？泛型约束怎么用？

- 解决问题：
  - 泛型是把类型参数化，用来写通用函数、通用类型
  - 让入参和返回值的类型保持关联

- 泛型约束
  - 用 extends 限制泛型参数能传入什么类型
  - 例如：配合 keyof，限制传入的key只能是对象已有的键

```
// T 必须具备 length 属性（数组、字符串都有length）
function getLength<T extends { length: number }>(val: T) {
  return val.length
}
getLength('abc') // ✅ string
getLength([1,2]) // ✅ array
getLength(123)   // ❌ number没有length


function getProp<T extends object, K extends keyof T>(obj: T, key: K): T[K] {
  return obj[key]
}
const user = {id:1,name:'zs'}
getProp(user, 'name') // ✅
getProp(user, 'xxx')  // ❌ 自动拦截不存在的key
```

### 9. 条件类型与 infer 怎么用？分发特性什么时候触发？

- 条件类型：类型层面的三元表达式

  ```
  type IsString<T> = T extends string ? 'yes' : 'no'
  ```

- infer: 在条件类型里提取类型，只能写在 extends 分支里，代表待提取的类型变量

  ```
  // 提取函数返回类型
  type MyReturnType<T> = T extends (...args: any[]) => infer R ? R : never
  type Fn = () => number
  type Ret = MyReturnType<Fn> // number
  
  // 提取数组元素类型
  type ItemType<T> = T extends Array<infer I> ? I : never
  type T = ItemType<string[]> // string
  
  type First<T extends any[]> = T extends [infer F, ...infer Rest] ? F : never
  type T1 = First<[number, string, boolean]> // number
  
  type MyAwaited<T> = T extends Promise<infer Inner> ? MyAwaited<Inner> : T
  // 单层Promise
  type R1 = Awaited<Promise<string>> // string
  // 多层Promise，自动递归解开
  type R2 = Awaited<Promise<Promise<number>>> // number
  // 不是Promise，原样返回
  type R3 = Awaited<boolean> // boolean
  ```

- 分发条件：裸类型参数参与条件才分发，包一层元组就不分发

  ```
  type Test<T> = T extends string ? 'yes' : 'no'
  // 传入联合：string | number
  type Res = Test<string | number> 
  // 等价于 Test<string> | Test<number>
  // => "yes" | "no"
  ```

### 10. 映射类型的原理？模板字面量类型是什么？

- 映射类型原理

  - 用 `[K in keyof T]` 遍历目标类型所有键，循环生成新对象类型
  - 可以通过 `-?`、`readonly` 修改可选和只读修饰符

  ```
  interface User {
    id: number
    name: string
  }
  type CopyUser = {
    [K in keyof User]: User[K]
  }
  // 和User结构一模一样
  
  // Readonly 实现原理——全部变为可选
  type MyReadonly<T> = {
    readonly [K in keyof T]: T[K]
  }
  // Required 实现原理——移除可选
  type MyRequired<T> = {
    [K in keyof T]-?: T[K]
  }
  
  // Partial 实现原理——全部变为可选
  type MyPartial<T> = {
    [K in keyof T]?: T[K]
  }
  ```

- 模板字面量类型：用拼接字面量类型，和 JS 模板字符串语法长得一样，但是在类型层面拼接字符串

  ```
  type Method = "GET" | "POST"
  type Path = "/api/user" | "/api/list"
  type Api = `${Method} ${Path}`
  // "GET /api/user" | "GET /api/list" | "POST /api/user" | "POST /api/list"
  ```

### 11. 手写常见内置工具类型

- Partial：所有属性变为可选
- Required：移除可选修饰符，全部属性必选
- Readonly：所有属性加上 readonly 只读
- Pick：挑选指定一组key，生成新类型
- Omit：剔除指定key，剩余属性组成新类型
- Exclude：从联合类型中剔除匹配的类型
- Extract：保留联合里匹配的类型，其余丢掉
- Record：用联合作为key，统一设置value类型
-  ReturnType：提取函数的返回值类型
- Awaited：递归解开Promise嵌套，拿到最终resolve值类型
- InstanceType：获取构造函数实例的类型

```
// 1. Partial：所有属性变为可选
type MyPartial<T> = {
  [K in keyof T]?: T[K]
}
interface User { id: number; name: string }
type T1 = Partial<User>
/*
{
  id?: number | undefined
  name?: string | undefined
}
*/

// 2. Required：移除可选修饰符，全部属性必选
type MyRequired<T> = {
  [K in keyof T]-?: T[K]
}
interface User2 { id?: number; name?: string }
type T2 = Required<User2>
/*
{
  id: number
  name: string
}
*/

// 3. Readonly：所有属性加上 readonly 只读
type MyReadonly<T> = {
  readonly [K in keyof T]: T[K]
}
interface User3 { id: number }
type T3 = Readonly<User3>
/*
{
  readonly id: number
}
*/

// 4. Pick：挑选指定一组key，生成新类型
type MyPick<T, K extends keyof T> = {
  [P in K]: T[P]
}
interface User4 { id: number; name: string; age: number }
type T4 = Pick<User4, "id" | "name">
/*
{
  id: number
  name: string
}
*/

// 5. Omit：剔除指定key，剩余属性组成新类型
type MyOmit<T, K extends keyof any> = Pick<T, Exclude<keyof T, K>>
interface User5 { id: number; name: string; age: number }
type T5 = Omit<User5, "age">
/*
{
  id: number
  name: string
}
*/

// 6. Exclude：从联合类型中剔除匹配的类型
type MyExclude<T, U> = T extends U ? never : T
type Origin = "a" | "b" | "c"
type T6 = Exclude<Origin, "a" | "b">
/*
"c"
*/

// 7. Extract：保留联合里匹配的类型，其余丢掉
type MyExtract<T, U> = T extends U ? T : never
type Origin7 = "a" | "b" | "c"
type T7 = Extract<Origin7, "a" | "b">
/*
"a" | "b"
*/

// 8. Record：用联合作为key，统一设置value类型
type MyRecord<K extends keyof any, T> = {
  [P in K]: T
}
type T8 = Record<"success" | "fail", { msg: string }>
/*
{
  success: { msg: string }
  fail: { msg: string }
}
*/

// 9. ReturnType：提取函数的返回值类型
type MyReturnType<T extends (...args: any[]) => any> = T extends (...args: any[]) => infer R ? R : never
function hello() { return 123 }
type T9 = ReturnType<typeof hello>
/*
number
*/

// 10. Awaited：递归解开Promise嵌套，拿到最终resolve值类型
type MyAwaited<T> = T extends Promise<infer V> ? MyAwaited<V> : T
type P = Promise<Promise<string>>
type T10 = Awaited<P>
/*
string
*/

// 11. Parameters：提取函数参数，组成元组
type MyParameters<T extends (...args: any[]) => any> = T extends (...args: infer Args) => any ? Args : never
type Fn = (a: number, b: string) => void
type T11 = Parameters<Fn>
/*
[number, string]
*/

// 12. InstanceType：获取构造函数实例的类型
type MyInstanceType<T extends abstract new (...args: any[]) => any> = T extends abstract new (...args: any[]) => infer Ins ? Ins : never
class Cat {}
type T12 = InstanceType<typeof Cat>
/*
Cat
*/

```

## 三、类型系统进阶

### 12. 类型收窄（类型保护）有哪些方式？断言有什么风险？

- 内置收窄：TS 通过判断，**把一个宽泛的联合类型，缩小到更具体的子类型**
  
  - `typeof`（判断基础类型）
  - `instanceof`（类/原型链）
  - `in`（检查属性存在）
  - 真值收窄（`if (x)` 排除 null/undefined）
  - 自定义类型守卫：`x is T` 谓词
  
  ```
  // typeof
  function foo(x: string | number) {
    if (typeof x === 'string') {
      x // string
    } else {
      x // number
    }
  }
  
  // instanceof
  class Dog {}
  class Cat {}
  function getPet(p: Dog | Cat) {
    if (p instanceof Dog) {
      p // Dog
    }
  }
  
  // in
  type A = { a: string }
  type B = { b: number }
  function f(x: A | B) {
    if ('a' in x) {
      x.a // string
    } else {
      x.b // number
    }
  }
  
  // 自定义类型守卫
  function isFish(pet: Fish | Bird): pet is Fish {
    return 'swim' in pet
  }
  ```
  
- 断言风险：**TS 完全放弃校验，断言错了编译阶段不报错，bug 全部留到运行时**

  ```
  const val: string | number = '123'
  // 错误断言，TS放行
  const n = val as number
  // 编译无报错，运行时你把string当number用就炸
  ```

### 13. 什么是结构类型系统（鸭子类型）？空对象类型 `{}` 有什么陷阱？

- 结构类型系统：TS 是结构类型系统，不看类型叫什么名字，值看它具备什么结构（成员）。

  ```
  interface Cat { name: string }
  interface Dog { name: string }
  
  const c: Cat = { name: '咪咪' }
  const d: Dog = c // ✅ 可以赋值！结构一样，名字不同没关系
  ```

- 空对象类型 `{}` 的陷阱

  - {}不是空对象，是「任何非 null/undefined 的值
  - 如果想要约束成对象，要用 `object`，而不是 `{}`

  ```
  let x: {}
  x = 123        // ✅ number
  x = 'abc'      // ✅ string
  x = true       // ✅ boolean
  x = []         // ✅ 数组
  x = {}         // ✅ 空对象
  x = null       // ❌
  x = undefined  // ❌
  
  const a: object = {}
  const a1: object = {}        // ✅ 对象
  const a2: object = [1,2,3]   // ✅ 数组
  const a3: object = () => {}  // ✅ 函数
  const a4: object = 123      // ❌ number（原始类型）
  const a5: object = 'abc'     // ❌ string（原始类型）
  const a6: object = null      // ❌ null
  ```

### 14. 递归类型怎么写？可变元组类型是什么？

- 递归类型：**：类型定义里，自身引用自己，用来处理嵌套结构（树、嵌套数组）**

  ```
  // 拍平数组
  type Flatten<T> = T extends Array<infer Item> ? Flatten<Item> : T
  type T1 = Flatten<number[][][]>
  /*
  number
  */
  type T2 = Flatten<[string, [number, [boolean]]]>
  /*
  string | number | boolean
  */
  
  interface TreeNode {
    id: number
    children?: TreeNode[]
  }
  ```

- 可变元组：**用 `...` 扩展，允许一部分是任意长度的同类型元组**

  ```
  type T = [string, ...number[]]
  const t1: T = ['a']          // ✅ 后面无数字
  const t2: T = ['a', 1]       // ✅
  const t3: T = ['a', 1, 2, 3] // ✅
  const t4: T = [1, 2]         // ❌ 第一项不是string
  
  type First<T extends any[]> = T extends [infer F, ...infer Rest] ? F : never
  type Last<T extends any[]> = T extends [...infer Rest, infer L] ? L : never
  type R1 = First<[1,2,3]> // 1
  type R2 = Last<[1,2,3]>  // 3
  
  type Demo = [string, ...boolean[], number]
  // 开头string，结尾number，中间任意数量boolean
  const d1: Demo = ['hi', true, false, 99] // ✅
  const d2: Demo = ['hi', 99] // ✅ 中间布尔为空
  ```

## 四、工程实践

### 15. tsconfig 里哪些配置最关键？strict 包含什么？

**结论：strict 一揽子开启 + paths/esModuleInterop/skipLibCheck 是项目标配；讲清每个严格项拦什么错误是加分点。**

- 必会核心项

| 配置 | 作用 |
| --- | --- |
| `strict` | 开启下述全部严格检查 |
| `noImplicitAny` | 隐式 any 报错（推断不出即报） |
| `strictNullChecks` | null/undefined 不再可赋给任意类型——最大价值项 |
| `strictFunctionTypes` | 函数参数逆变检查 |
| `noUncheckedIndexedAccess` | 索引访问自动带 undefined（防越界，很多团队开） |
| `esModuleInterop` | CJS/ESM 互操作（默认导入行为修正） |
| `skipLibCheck` | 跳过 node_modules 类型检查，提速编译 |
| `paths` / `baseUrl` | 路径别名（build 后运行时解析要靠打包器配套） |
| `isolatedModules` | 强制单文件可独立转译（配合 esbuild/swc/Babel） |

### 16. 声明文件（.d.ts）怎么写？什么时候需要？

- `.d.ts` 是**类型声明文件**，只放类型，没有运行时代码

- 作用：给 JS 代码、第三方无类型包、全局变量、模块补充类型，让 TS 识别它们

- 怎么写：tsconfig.json 的 include 需要命中

  ```
  {
    "compilerOptions": {
      "strict": true
    },
    "include": [
      "src/**/*.ts",
      "src/**/*.d.ts",
      "src/global.d.ts",
      "src/.env.d.ts"
    ]
  }
  
  ```

  - 全局声明（全局作用域，没有import、export，全局都生效）

    ```
    // global.d.ts
    declare const APP_VERSION: string
    
    interface Window {
      $loading: () => void
    }
    ```

  - 模块声明（declare module）

    当代码 `import xxx from "xxx-package"` 的时候，这个模块的类型就是这里面定义的

    ```
    declare module 'xxx-package' {
      export function hello(name: string): void
      export const version: string
    }
    ```

  - 模块扩充，给已有库追加类型

    ```
    import axios from 'axios'
    declare module 'axios' {
      interface AxiosRequestConfig {
        showLoading?: boolean
      }
    }
    // 之后 axios 请求配置可以传 showLoading
    ```

- 开发库时，通过配置"declaration": true,TS 在输出 JS 的同时，自动为每个 ts 文件生成对应的 `.d.ts` 声明文件

  ```
  {
    "compilerOptions": {
      "outDir": "./dist",
      "declaration": true,
      // 可选：declarationDir 单独指定 d.ts 输出目录
      // "declarationDir": "./dist/types"
    },
    "include": ["src/**/*"]
  }
  
  src/index.ts      → 编译后 → dist/index.js + dist/index.d.ts
  src/utils.ts      → 编译后 → dist/utils.js + dist/utils.d.ts
  ```

- 什么时候需要

  - 纯js 包没有自带类型声明（npm 包没有 `index.d.ts`，也没有 `@types/xxx`）
  - 项目里挂载了**全局变量、全局方法**（window 上挂的属性）
  - 写类库，`declaration: true` 自动生成 d.ts；也可以手动手写声明
  - 扩展已有库的类型

### 17. Vue3 + TS 项目里，类型约束怎么落地？

- props 类型约束

  ```
  const props = withDefaults(defineProps<{
    id?: number
    name: string
  }>(), {
    id: 0
  })
  ```

- Emits 类型约束

  - 用 DOM 事件类型对照
    - 点击：`MouseEvent`
    - input 输入：`Event` / `InputEvent`
    - change：`Event`
    - 键盘事件：`KeyboardEvent`
    - 焦点：`FocusEvent`

  ```
  const emit = defineEmits<{
    (e: 'submit', payload: { value: string }): void
    (e: 'close'): void
  }>()
  emit('submit', { value: 'xxx' })
  ```

- Ref / Reactive

  基础类型自动推导；复杂对象建议显式标注

  ```
  interface User { name: string }
  const user = ref<User>({ name: '' })
  ```

### 18. React + TS 类型约束落地

- props 类型

  ```
  interface UserCardProps {
    id: number
    name: string
    avatar?: string
    onClick: (id: number) => void
  }
  const UserCard = ({ id, name, avatar, onClick }: UserCardProps) => {
    return <div onClick={() => onClick(id)}>{name}</div>
  }
  ```

- children 类型

  ```
  interface CardProps {
    children: React.ReactNode
  }
  const Card = ({ children }: CardProps) => <div>{children}</div>
  ```

- useState

  ```
  interface User { name: string }
  // ✅ 推荐
  const [user, setUser] = useState<User | null>(null)
  // user 初始 null，后续 setUser({name:'xxx'})
  ```

- useRef

  ```
  // DOM ref
  const domRef = useRef<HTMLDivElement>(null)
  // 配合 ! 非空断言：domRef.current! （有风险）
  
  // 存业务数据
  const timerRef = useRef<number | undefined>(undefined)
  ```

- 自定义 Hook

  ```
  function useToggle(init: boolean): [boolean, () => void] {
    const [v, setV] = useState(init)
    return [v, () => setV(p => !p)]
  }
  ```

  
