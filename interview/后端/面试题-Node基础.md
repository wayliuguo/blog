# 面试题 · Node 基础

## 事件循环与异步

### Node 事件循环机制，各个阶段顺序及执行逻辑？

- 整体：Node 事件循环由 C++ 的 libuv 驱动，负责调度异步回调，和浏览器事件循环不一样：浏览器是宏任务→微任务→渲染；Node 是按阶段流转，**阶段之间清空微任务**
- 六个阶段顺序与职责
  - times
    - 执行 `setTimeout` / `setInterval` 到期回调
  - pending callbacks（I/O 回调延迟）
    - 执行一些推迟到本轮循环的 I/O 回调，例如 TCP 错误。
    - 大部分普通文件、网络 I/O 回调放在 poll
  - idle, prepare：libuv 内部自用，业务代码不会注册回调到这里
  - poll（核心）：依次执行I/O 回调
  - check
    - 专门跑 setImmediate 回调
  - close callbacks
    - 资源关闭回调，例如 `socket.on('close')`
- 微任务队列
  - `process.nextTick` > Promise.then/catch/finally
- 执行规则
  - 每一个阶段执行完毕之后，**先把全部微任务队列清空，才进入下一个阶段**
  - 例子：timers 阶段回调跑完 → 清空 nextTick + Promise 微任务 → 再进入 pending callbacks

### 宏任务、微任务在 Node 里和浏览器的区别？

- 浏览器：执行一个宏任务 → 清空所有微任务 → 渲染（可选）→ 下一个宏任务
-  Node 依靠 libuv 分阶段跑，**每个阶段执行完该阶段的宏任务之后，清空全部微任务，再进入下一个阶段**
- 另外分类也不一样：
  - Node 里 `setImmediate` 是独立 check 阶段宏任务；浏览器没有。
  - Node 微任务有优先级：`process.nextTick` 高于 Promise 微任务；浏览器里没有 nextTick。
  - `setTimeout(fn,0)` 在 Node 不一定比 setImmediate 先跑，浏览器里一般先执行。

## 模块系统

### require 加载模块的完整流程？

1. 先判断是不是内置模块，命中直接返回。
2. 不是内置模块，把 id 转为绝对路径，查模块缓存 `require.cache`，命中直接返回 `module.exports`。
3. 缓存没有，新建 `Module` 实例并放入缓存，然后按后缀规则解析：`.js`、`.json`、`.node`，目录的话找 `package.json` 的 `main` 或者 `index.js`。
4. 拿到文件内容后，用 `(function(exports, require, module, __filename, __dirname){...})` 包装，在新作用域执行。
5. 执行完成，返回 `module.exports`

### module.exports 和 exports 的区别？

- `exports` 只是 `module.exports` 的一个初始引用，一开始两者指向同一个对象。
-  给 `exports.xxx` 追加属性没问题；但如果直接 `exports = 新值`，只是改了 `exports` 这个局部变量的指向，不会影响 `module.exports`，最终导出还是 `module.exports`。
- Node 返回的永远是 `module.exports`。

```
// 初始
const module = {
  exports: {}   // 堆里有一个空对象，记为 对象A
}
const exports = module.exports;

// 冲突
exports = { name: "test" }（对象B）
- `module.exports` → 对象 A（没变！）
- `exports` → 对象 B
此时exports 和 module.exports 断开了

// 错误例子, 对外导出看不到b
module.exports = { a: 1 }
exports.b = 2
```



## 运行时模型

### Node 单线程模型，为什么不会阻塞？

- Node 单线程指 JS 执行线程单线程
- 依靠操作系统异步 I/O 和 libuv 线程池把耗时等待剥离出去，主线程只负责调度和执行 JS 回调，所以 I/O 密集场景不会阻塞
- CPU 密集场景依然会阻塞主线程

```
Application (你写的 JS 代码)
        │
        ▼
     ┌──────────────┐
     │   V8 引擎     │  解析 / JIT 编译 / 执行 JS / GC
     └──────┬───────┘
            │  Node.js Bindings（JS 调用桥接到底层 C/C++）
            ▼
     ┌──────────────┐
     │    libuv      │  Event Loop（事件循环）
     │              │  Thread Pool（线程池）
     └──────┬───────┘
            │
            ▼
     Operating System
     epoll / kqueue / IOCP（I/O 事件通知）
```



### process 对象常用属性与事件？

- `process` 是 Node 全局对象，代表当前进程，提供进程信息、控制能力、事件监听
- 常用属性
  - **`process.argv`**：命令行参数数组。`[0]` 是 node 可执行路径，`[1]` 是脚本路径，后面才是传入参数。
  - **`process.env`**：环境变量对象，常用 `NODE_ENV` 在这里取。
  - **`process.pid`**：当前进程 ID。
  - **`process.platform`**：操作系统标识，`darwin` / `linux` / `win32`。
  - **`process.version`**：Node 版本字符串；`process.versions` 包含 v8、uv 等全套依赖版本。
  - **`process.execPath`**：node 可执行文件绝对路径。
  - **`process.exitCode`**：进程退出码，默认 0 正常。
  - **`process.stdout / process.stderr / process.stdin`**：标准输出、错误输出、标准输入流。

## Buffer 与 Stream

### stream 四种类型，流动模式、暂停模式、背压问题？

- Node 四种流：**Readable（可读）、Writable（可写）、Duplex（双工）、Transform（转换）**
- 可读流默认是暂停模式；监听 `data`、`pipe`、`resume()` 会切到流动模式，自动推数据。
- 背压：生产者速度 > 消费者速度，下游缓冲区超过 `highWaterMark`，`write()` 返回 false；下游排空后触发 `drain`，通知上游放慢 / 恢复发送；
- `pipe` / `pipeline` 自动处理背压，手写 `data` 事件容易丢失背压控制、内存暴涨

## 全局与事件

### EventEmitter 使用、事件泄露问题？

- 使用

```
const EventEmitter = require('events');
const emitter = new EventEmitter();

// 持续监听
emitter.on('hello', (msg) => {
  console.log(msg);
});
// 只触发一次，触发后自动移除
emitter.once('hello', (msg) => {});

// 触发事件
emitter.emit('hello', 'hi');

// 移除监听
emitter.off('hello', handler);
// 移除该事件全部监听
emitter.removeAllListeners('hello');

```

- 事件泄露
  - **EventEmitter 内部维护一个事件监听器数组，保存着回调函数引用**。 只要 Emitter 实例还存活，回调函数就不会被 GC；回调闭包如果引用了大对象，这块内存就释放不掉
  - 场景
    - **Emitter 长期存活，反复注册监听但不 remove**（比如全局单例、process、长连接 socket），监听越来越多。
    - **监听回调持有外部大对象，忘记解绑**；即使你以为业务对象不用了，因为还被 emitter 的监听器列表引用，GC 回收不了。
