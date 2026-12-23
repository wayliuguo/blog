# 面试题 · JS

## 一、基础和数据类型

### 1. JS 有哪些数据类型？存储上有什么区别？

- 原始类型（7 种）
  - `Undefined` / `Null` / `Boolean` / `Number` / `String` / `Symbol` / `BigInt`
- 引用类型
  - `Object`（含 Array、Function、Date、RegExp 等都是 Object 的子类型）
- 存储差异
  - 原始类型：栈中直接存值，大小固定，按值访问
  - 引用类型：栈中存引用地址，实体在堆中，赋值/传参传递的是地址

### 2. 类型检测的方式有哪些？各自的问题？

- `typeof` 适合基础类型，数组、null 会误判；
- `instanceof` 检测原型链，适合引用类型，跨 iframe 会失效；
- `Object.prototype.toString.call()` 最标准，能区分绝大多数内置类型；
-  `constructor`，容易被篡改；
- ES6 新增 `Array.isArray` 专门判数组

### 3. 浅拷贝与深拷贝的区别？深拷贝怎么做？

- 浅拷贝只复制一层，引用类型只拷贝地址，新旧对象共用同一块堆内存，改引用属性会互相影响；
- 深拷贝递归复制所有层级，拿到完全独立副本。
- 深拷贝常用：结构化克隆 `structuredClone`、递归手写、JSON 序列化（有很多坑）、第三方库如 Lodash `cloneDeep`。

- 手写要点

  ```js
  function deepClone(obj, map = new WeakMap()) {
    if (obj === null || typeof obj !== 'object') return obj
    if (map.has(obj)) return map.get(obj)   // 循环引用
    const res = Array.isArray(obj) ? [] : {}
    map.set(obj, res)
    for (const key of Reflect.ownKeys(obj)) {
      res[key] = deepClone(obj[key], map)
    }
    return res
  }
  ```


### 4. 为什么 0.1 + 0.2 !== 0.3？浮点数精度丢失怎么解决？

- JS 数字是 IEEE 754 双精度浮点数，0.1 / 0.2 的二进制是无限循环小数
- 先放大成整数运算，再除以倍数解决
- 精确计算转整数或用 BigInt / decimal 库。

### 5. `===` 与 `Object.is` 的区别？

**结论：`Object.is` 修正了 `===` 的两个反直觉点——它认为 `NaN` 等于自身，且区分 `+0` 与 `-0`。**

| 比较 | `===` | `Object.is` |
| --- | --- | --- |
| `NaN` 与 `NaN` | `false` | `true` |
| `+0` 与 `-0` | `true` | `false` |
| 其余情况 | 类型 + 值相等 | 与 `===` 一致 |

```js
NaN === NaN          // false
Object.is(NaN, NaN)  // true
+0 === -0            // true
Object.is(+0, -0)    // false
```

- **原理**：`===` 走「严格相等比较」，NaN 不等于任何值、±0 视为相等；`Object.is` 走 **SameValue** 算法，专门修正了这两点。

### 6. Map 和 Set

- Map：键值对集合，键可以是任意类型（对象、函数等），有序（按顺序插入）
  - 常见使用场景：
    - 用来存储了集合：`还款方式_计息方式: {xxx}`
- Set：值的集合，元素不重复，按顺序插入
  - 常见使用场景：
    - 去重展示
    - 权限集合判断：`permissionSet.value.has('xxx')`

## 二、作用域与闭包

### 7. let、const、var 的区别？对作用域与作用域链的理解？

- var 函数作用域 + 变量提升 + 可重复声明；
- let/const 块级作用域 + 暂时性死区；
- const 声明后不能重新赋值（引用类型可以改内部属性）。
- 作用域在「定义时」确定（词法作用域）查找变量沿作用域链由内向外。

### 8. 对闭包的理解？有什么应用与风险？

**结论：闭包 = 函数 + 其定义时的词法作用域；本质是内层函数持有外层变量的引用，使外层变量 escaping 后无法回收。**

- 定义与成因
  - 内层函数引用了外层函数的变量，且内层函数被返回或传递到外部
  
- 应用场景
  - 私有变量 / 模块模式（IIFE + 闭包）
  - 防抖节流的 timer、缓存 memoize 的 cache
  - 柯里化、 once 函数
  
- 经典陷阱：循环中的 var

  ```js
  for (var i = 0; i < 3; i++) {
    setTimeout(() => console.log(i)) // 3 3 3
  }
  // 改 let：每次迭代产生新绑定，输出 0 1 2
  // var 不动：包一层 IIFE 传值
  ```

- 经验输出题
  
  ```
  function outer () {
    let a = 1
    function inner () {
      a = 2
      console.log(a) // 2
      console.log(arguments.callee.caller.a) // undefined
    }
    inner()
    console.log(a) // 2 重点理解这里
    return function outerInner () {
      console.log(a) // 2
    }
  }
  let fn = outer()
  fn()
  ```
  
- 风险与追问
  
  - 闭包引用的变量常驻内存 → 不再使用的闭包置 null 释放
  - 无脑说「闭包导致内存泄漏」不准确：是闭包延长了生命周期，泄漏指「不再需要却回收不掉」

### 9. JS 的垃圾回收机制？常见内存泄漏有哪些？

- JS 垃圾回收是自动的，早期有引用计数，无法处理循环引用
- V8 基于代际假说做分代回收，堆分为新生代和老生代。
  - 新生代：
    - Scavenge：From/To 两个空间，存活对象复制到 To，牺牲空间换速度；
    - 晋升：存活过一轮或 To 空间使用超限 → 进老生代
  - 老生代：
    - 标记清除：从根（全局对象、调用栈）出发标记是否可达，不可达的进行清除
    - 标记整理：清除后内存碎片多时整理移动对象
    - 增量、并发：用增量、并发标记减少主线程停顿

- 常见泄漏场景
  - 意外的全局变量（未声明赋值挂到 window）
  - 被遗忘的定时器/回调（setInterval 持有外部引用）
  - 闭包滥用
  - 脱离 DOM 的引用（JS 变量还存着已从页面移除的节点）
- 排查手段：Performance 面板录制 + Memory 堆快照对比（Shallow/Retained Size）
- 加分项：`WeakMap`/`WeakSet` 弱引用不阻止回收，适合给 DOM/对象挂元数据

## 三、this 与原型

### 10. this 的绑定规则？箭头函数与普通函数的区别？

- this 一共 4 条绑定优先级：new 绑定 > 显式绑定（call /apply/bind）> 隐式绑定（对象调用）> 默认绑定（全局 / 严格模式 undefined）。
- 箭头函数没有自己的 this，继承外层词法作用域的 this，不能当构造函数，没有 arguments，不能用 call/apply 改变 this

| 规则 | 触发方式 | this 指向 |
| --- | --- | --- |
| 默认绑定 | 独立函数调用 | window（严格模式 undefined） |
| 隐式绑定 | `obj.fn()` | 点号前的 obj |
| 显式绑定 | call/apply/bind | 指定对象 |
| new 绑定 | `new Fn()` | 新创建的实例 |

### 11. call、apply、bind 的区别？手写思路？

- `call`、`apply` 都是立刻执行函数，改变 `this`；`call` 参数逐个传，`apply` 传数组；
- `bind` 返回新函数，不会马上执行，`this` 永久绑定，还可以预置参数。
- 手写核心：把目标函数挂载到指定 `this` 对象上，执行完再删掉

- 手写 call（核心思路：把函数临时挂到 ctx 上转成隐式绑定）

  ```js
  Function.prototype.myCall = function (ctx, ...args) {
    ctx = ctx == null ? globalThis : Object(ctx)
    const key = Symbol('fn')
    ctx[key] = this            // 把函数挂到 ctx 上 → 隐式绑定
    const bound = ctx[key]
    const res = bound(...args) // 此时 this 即 ctx
    delete ctx[key]
    return res
  }
  ```

- 手写 apply（与 call 唯一差别：第二参是数组，做容错）

  ```js
  Function.prototype.myApply = function (ctx, args = []) {
    ctx = ctx == null ? globalThis : Object(ctx)
    const key = Symbol('fn')
    ctx[key] = this
    const bound = ctx[key]
    const res = bound(...Array.from(args))  // 容错类数组/非数组入参
    delete ctx[key]
    return res
  }
  ```

- 手写 bind（三个考点：返回新函数、预设参数、new 时 this 失效）

  ```js
  Function.prototype.myBind = function (ctx, ...preset) {
    const fn = this
    function bound(...args) {
      // new 调用时 this 指向新实例，此时绑定的 ctx 失效（new 优先级更高）
      return fn.apply(this instanceof bound ? this : ctx, [...preset, ...args])
    }
    // 保住原型链：new 出来的实例仍能访问原函数原型方法
    bound.prototype = Object.create(fn.prototype)
    return bound
  }
  ```

### 12. 对原型与原型链的理解？new 操作符做了什么？

1. 原型

   - 每个构造函数都有`prototype`属性，指向它的原型对象
   - 通过`new`创建对象实例时，实例的内部`__proto__`指向这个构造函数的`prototype`
   - 原型对象本身也是对象，也可以通过`__proto__`指向它对应的原型对象，层层往上，到`Object.prototype`，直到null
2. 作用
   - 实现属性和方法共享：多个实例共用原型上的方法和属性，不需要每个实例都复制一篇，节省内存
   - 实现继承：JS 基于原型继承，让对象可以复用另一个对象的属性、能力

3. 原型链过长副作用
   1. 属性查找变慢：访问一个不存在的属性，要一路遍历整条链，链路越深开销越大。
   2. 容易意外覆盖、污染：上层原型同名属性会被读到，不经意拿到不是自己预期的值；修改原型属性会影响所有下游对象。
   3. `hasOwnProperty` 区分成本上升，不注意就误把原型上的属性当成自身属性。
   4. 部分遍历（`for...in`）会遍历原型链上可枚举属性，不做过滤容易多出意料之外的键。


- 手写 new（高频，四步）

  ```js
  function myNew(Ctor, ...args) {
    const obj = Object.create(Ctor.prototype)  // ① 建空对象挂原型
    const res = Ctor.apply(obj, args)          // ② 绑 this 执行
    return res instanceof Object ? res : obj   // ③④ 显式返回对象则替换，否则返回新对象
  }
  ```


## 四、异步编程

### 13. 事件循环（Event Loop）是什么？宏任务与微任务？

- 事件循环：事件循环是 JS 实现异步的调度机制，主线程维护调用栈，异步操作交给浏览器 / 宿主环境（定时器、网络请求、IO），回调按照宏/微任务进入任务队列，调用栈空了按规则从队列中取任务继续执行
- 微任务的优先级更高，本轮内一次清空，常见有：promise.then\catch\finally、MutationObserver、queueMicrotask
- 宏任务优先级低，一轮循环只拿一个，常见有：setTimeout、setInterval、script、I/O、UI渲染、setImmediate（Node）
  - I/O：指网络、文件、输入输出这类异步操作完成后的回调任务
    - 浏览器里：`fetch / xhr` 网络请求完成、用户点击 / 键盘输入等事件回调，属于 I/O 类任务，进入任务队列。 
    - Node 里：`fs` 文件读写、tcp 读写等异步 I/O 的回调，在事件循环对应阶段处理

  - UI 渲染：标准流程：一个任务跑完 → 清空全部微任务 → 如果到了渲染时机，才执行渲染流程

- 标准大致顺序：
  - 执行同步代码（调用栈）
  - 栈清空 → 执行所有微任务
  - 必要时进行页面渲染
  - 取一个宏任务执行，循环往复

### 14. async/await 的原理与执行顺序？

- `async/await` 是 Promise 的语法糖，`async` 函数默认返回 Promise；`await` 后面跟 Promise，会暂停当前函数执行，让出主线程，等待 Promise 决议，之后恢复函数继续往下跑。
- 执行顺序：同步先走，遇到 await 把剩下逻辑打包成微任务，本轮微任务队列排队。

- 必会输出题

  ```js
  async function a() {
    console.log('a-1')
    await b()
    console.log('a-2')       // 微任务
  }
  async function b() {
    console.log('b') 
    setTimeout(() => console.log('timeout'), 0)
  }
  a()
  console.log('sync')
  // a-1 → b → sync → a-2 → timeout
  ```

## 五、ES6+ 核心

### 15. Proxy 与 Reflect 的作用？和 defineProperty 的区别？

- `Object.defineProperty` 是给单个属性添加监听，只能拦截读写，无法监听新增、删除属性、数组下标
- `Proxy` 是对整个对象做代理，拦截多种操作，是 Vue3 响应式的基础，Reflect 提供对应对象操作的标准化方法，行为统一，适合和 Proxy 配套使用

### 16. ES Module 与 CommonJS 的区别？

1. 标准来源
   1. CommonJS 是社区标准，是通过新增API 来实现
   2. ES Module（ESM）是官方标准，通过新增语法实现
2. 运行时态
   1. CommonJS 是**运行时加载**，`require` 就是函数调用，可以写在任意位置，条件加载、动态路径都很方便，静态分析困难，难以 tree‑shaking
   2. ES Module（ESM）是**编译阶段（静态分析）**就解析 `import / export` 声明，能拿到导入导出关系，支持 tree‑shaking；`import` 声明必须放在顶层，不能嵌套在 if、函数里（动态 import () 除外）

## 六、高频手写与 DOM

### 17. 防抖与节流的区别与实现？

- **防抖「停手后才执行一次」，节流「按频率均匀执行」；搜索输入用防抖，滚动/按钮用节流。**

- 实现（时间戳版节流 + 定时器版防抖）

  ```js
  function debounce(fn, wait) {
    let timer
    return function (...args) {
      clearTimeout(timer)
      timer = setTimeout(() => fn.apply(this, args), wait)
    }
  }
  function throttle(fn, wait) {
    let last = 0
    return function (...args) {
      const now = Date.now()
      if (now - last >= wait) {
          last = now;
          fn.apply(this, args) 
      }
    }
  }
  ```
  
  

### 18. DOM 事件流是什么？事件委托的原理与优缺点？

- DOM 事件流分三个阶段：捕获阶段、目标阶段、冒泡阶段。
- 事件委托利用事件冒泡，把子元素的事件监听绑在父元素上，通过 `event.target` 判断触发源。
  - 优点|作用：减少事件绑定数量、支持动态新增子元素；
  - 缺点：部分事件不冒泡、层级太深会有判断开销，要注意阻止冒泡带来的问题

- 事件委托

  ```js
  list.addEventListener('click', (e) => {
    const btn = e.target.closest('button')
    if (!btn) return
    handle(btn.dataset.id)
  })
  ```

### 19. 什么是 JS 沙箱？实现思路有哪些？

- JS 沙箱：**让一段不受信任的 JS 在受限环境运行，限制它对全局对象、DOM、BOM 的访问，隔离变量污染、防止恶意篡改全局状态**
- 主要用途：在线代码编辑器、低代码平台、微前端、执行第三方脚本

- 实现思路：

  - 快照沙箱

    - 原理：切应用前保存 window 快照；卸载时对比差异，还原

    ```
    class SnapshotSandbox {
      constructor() {
        this.windowSnapshot = {};
        this.modifiedProps = {};
      }
      activate() {
        // 激活：保存当前 window 快照
        this.windowSnapshot = Object.assign({}, window);
      }
      deactivate() {
        // 卸载：对比，把改动过的属性恢复
        for (const key in window) {
          if (window.hasOwnProperty(key) && !(key in this.windowSnapshot)) {
            delete window[key];
          } else if (window[key] !== this.windowSnapshot[key]) {
            window[key] = this.windowSnapshot[key];
          }
        }
      }
    }
    
    // 测试
    const sandbox = new SnapshotSandbox();
    sandbox.activate();
    window.xxx = 100;
    console.log(window.xxx); // 100
    sandbox.deactivate();
    console.log(window.xxx); // undefined
    
    ```

  - Proxy 代理沙箱

    - 原理：给子应用一个假 window，写操作落在代理对象，不污染真实 window

    ```
    class ProxySandbox {
      constructor() {
        this.fakeWindow = {};
        this.proxy = new Proxy(this.fakeWindow, {
          get(target, prop) {
            // 优先读 fakeWindow，没有再去真实 window
            if (Reflect.has(target, prop)) {
              return Reflect.get(target, prop);
            }
            return Reflect.get(window, prop);
          },
          set(target, prop, value) {
            // 写入代理对象，不污染原生 window
            return Reflect.set(target, prop, value);
          }
        });
      }
    }
    
    // 执行代码工具，with 把变量查找指向 proxy
    function runInSandbox(code, proxyWin) {
      const fn = new Function('fakeWindow', `
        with(fakeWindow) {
          ${code}
        }
      `);
      fn(proxyWin);
    }
    
    // 测试
    const sandbox = new ProxySandbox();
    runInSandbox(`a = 99`, sandbox.proxy);
    console.log(sandbox.fakeWindow.a); // 99
    console.log(window.a); // undefined
    ```

  - iframe 沙箱

    ```
    <iframe id="sandboxIframe" sandbox="allow-scripts"></iframe>
    <script>
    const iframe = document.getElementById('sandboxIframe');
    const iframeWin = iframe.contentWindow;
    // 沙箱内独立 window，和主页面隔离
    iframeWin.eval(`
      var innerVal = 123;
      console.log('iframe 内部', innerVal);
    `);
    // 主页面拿不到 innerVal
    console.log(iframeWin.innerVal);
    </script>
    ```
