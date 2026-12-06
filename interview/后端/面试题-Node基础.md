# 面试题 · Node 基础

## 事件循环与异步

1. Node 事件循环机制，各个阶段顺序及执行逻辑？
2. 宏任务、微任务在 Node 里和浏览器的区别？

## 模块系统

3. CommonJS 和 ES Module 的差异、加载时机、循环引用处理？
4. require 加载模块的完整流程？
5. module.exports 和 exports 的区别？

## 运行时模型

6. Node 单线程模型，为什么不会阻塞？
7. process 对象常用属性与事件？

## Buffer 与 Stream

8. Buffer 是什么，和 ArrayBuffer 区别？
9. stream 四种类型，流动模式、暂停模式、背压问题？

## 文件与路径

10. path、fs 常用 API，fs 同步 / 异步、promisify 改造？
11. `__dirname`、`__filename`、`require.resolve` 含义？

## 全局与事件

12. Node 全局对象有哪些？
13. EventEmitter 使用、事件泄露问题？
