# 面试题 · HTML

## 1. src 和 href 的区别

- `src` 是引入资源，浏览器会去获取、嵌入这个资源，同步script阻塞页面
- `href` 是建立链接关系，告诉浏览器这是一个资源地址，不会立刻加载资源，不阻塞页面
- a`、`link` 用 `href`；`img`、`script`、`video` 用 `src

## 2. 对 HTML 语义化的理解

- **概念**：按内容结构选标签，让标签名表达「这块是什么」。
- **价值**：
  - 机器友好：SEO 爬虫、屏幕阅读器都能解析结构；
  - 开发友好：可读性、可维护性高。
- 常用语义化标签：
  - `header`：头部；
  - `nav`：导航；
  - `main`：主内容（每页一个）；
  - `article`：独立成篇的内容；
  - `section`：主题区块；
  - `aside`：侧边栏；
  - `footer`：底部。

## 3. script 标签中 defer 和 async 的区别

- `defer` 和 `async` 都可以让脚本下载不阻塞 HTML 解析
- 区别在于：
  - `async` 下载完成就立刻执行，顺序不确定
  - `defer` 下载完不马上执行，等到 HTML 解析完成、DOMContentLoaded 之前按标签顺序执行

## 4. 常用的 meta 标签

- **charset**：特殊简写，指定文档字符编码

  ```
  <meta charset="UTF-8">
  ```

- **name + content**：自定义元数据（SEO、爬虫、设备）

  ```
  <meta name="description" content="页面介绍">
  ```

- `keywords`：页面关键词，现在权重很低

  ```
  <meta name="keywords" content="js,前端">
  ```

- `viewport`：移动端最重要，控制视口，做响应式

  ```
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  ```

  

## 5. HTML5 有哪些更新

- **语义化标签**：header/nav/main/article/section/aside/footer。
- **媒体**：`video` / `audio`（+ `source` 多格式兜底）。
- **表单增强**：
  - 新类型：`email` / `url` / `number` / `range` / `color` / `date` / `time` / `search` 等（自带校验与专用键盘）；
  - 新属性：`placeholder` / `autofocus` / `required` / `pattern`（正则校验）/ `multiple`；
  - 新事件：`oninput` / `oninvalid`。
- **绘图**：`canvas`（JS 绘制位图）、内联 SVG。
- **存储**：localStorage / sessionStorage（替代 Cookie 的本地存储）。
- **Web API**：Web Workers、WebSocket、Geolocation、拖放 API、`querySelector(All)`。
- 其他：`progress/meter` 进度条、历史管理 `history.pushState`。

## 6. iframe 的优点和缺点

- 优点：可以隔离独立页面、复用组件、嵌入第三方内容
- 缺点：会增加 HTTP 请求、阻塞页面加载、破坏路由和历史栈，存在安全风险，也不利于 SEO

## 7. 资源提示：preload / prefetch / preconnect / dns-prefetch

- `preconnect` ：提前完成 DNS + TCP + TLS 建连
- `dns-prefetch`：只提前 DNS 解析（preconnect 的兜底）
- `preload`：**当前页马上要用**，提前高优加载
- `prefetch`：**将来可能用**，空闲时低优预取
- `modulepreload`：浏览器原生标准，提前下载模块，并且解析、编译，存入模块映射表

## 8. 跨标签页通信有哪些方式

1. **Broadcast Channel AP**

   ```
   // 标签页A
   const bc = new BroadcastChannel('channel-name');
   bc.postMessage({ type: 'hello' });
   
   // 标签页B
   const bc = new BroadcastChannel('channel-name');
   bc.onmessage = (e) => { console.log(e.data) };
   
   ```

2. **localStorage + storage 事件**

   ```
   // 一个页面写 localStorage
   localStorage.setItem('msg', 'xxx');
   // 其他同源页面监听 storage
   window.addEventListener('storage', e => {
     console.log(e.key, e.newValue);
   })
   ```

3. **window.open + postMessage**

   必须是**当前页面主动打开**的窗口；如果是用户手动新开标签页，拿不到对方 window 对象；可以跨域（要指定正确 targetOrigin）

   ```
   const win = window.open('xxx.html');
   win.postMessage(data, '*');
   ```

4. `SharedWorker`

   主页面通过 `new SharedWorker` 连接，用 `port` 收发消息；worker 内部监听 `connect` 拿到端口，每个页面是独立 port，可以广播给所有连接页面。适合多标签页状态同步

   ```
   // main.js
   const worker = new SharedWorker('./shared-worker.js');
   // 拿到通信端口
   const port = worker.port;
   
   // 接收 worker 消息
   port.onmessage = (e) => {
     console.log('收到消息：', e.data);
   };
   
   // 向 shared worker 发送消息
   port.postMessage({ msg: '来自标签页' });
   
   // 报错监听
   worker.onerror = (err) => {
     console.error(err);
   };
   
   
   // shared-worker.js
   const ports = [];
   
   // 有新页面连接时触发
   self.onconnect = (e) => {
     const port = e.ports[0];
     ports.push(port);
   
     // 监听这个页面发来的消息
     port.onmessage = (ev) => {
       console.log('worker 收到：', ev.data);
       // 广播给所有连接的标签页
       ports.forEach(p => {
         p.postMessage('广播：' + ev.data.msg);
       });
     };
   
     // 启动端口
     port.start();
   };
   ```
