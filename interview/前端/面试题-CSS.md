# 面试题 · CSS

## 1. 隐藏元素的方法有哪些

- `display: none`不占空间、不响应事件、会重排

- `visibility: hidden`：占空间，不响应事件，不重排

- `opacity: 0`：占空间，响应事件，不重排（走合成层）

- `position: absolute` 移出视口：脱离文档流、响应事件、会重排

- `transform: scale(0)`：占空间，不响应事件，不重排（走合成层）

- `clip-path` / `clip`：占空间，不响应事件，不重排

  ```
  .hide { clip-path: inset(100%); }
  ```

- z-index 

## 2. 对盒模型的理解

- CSS 盒模型分为标准盒模型和 IE 怪异盒模型
- 标准盒模型 `width` 只代表内容区宽度，总宽 = content + padding + border + margin
- `box-sizing: border-box` 是怪异盒，`width` 包含 content、padding、border

## 3. 对 BFC 的理解，如何创建 BFC

- **定义**：块级格式化上下文，是一块独立的布局区域，内部外部布局互不影响
- **触发条件**（满足其一）：
  - 根元素；
  - `float` ≠ none；
  - `position`: absolute / fixed；
  - `display`: inline-block / table-cell / flex / **flow-root**（专治 BFC 的新值，无副作用）；
  - `overflow`: hidden / auto / scroll。
- BFC 有 3 个核心特性：
  1. **BFC 内部，垂直方向的 margin 会发生 margin 折叠**
  1. **BFC 不会和浮动元素重叠**（经典：两栏自适应布局原理）
  1. **计算 BFC 的高度时，里面的浮动元素也会被算进去！**


三个场景对应的例子（都可实际跑通）：

```html
<!-- 例 1：margin 折叠 —— 包一层 BFC 容器，上下间距变成 40px 而不是折叠成 20px -->
<style>
  .bfc-wrap { display: flow-root; }
  .box { margin: 20px 0; background: #eee; }
</style>
<div class="box">上面</div>
<div class="bfc-wrap"><div class="box">下面（被 BFC 隔开，margin 不再折叠）</div></div>

<!-- 例 2：自适应两栏布局 —— 左栏浮动固定宽，右栏触发 BFC 不与浮动重叠 -->
<style>
  .left { float: left; width: 200px; height: 200px; background: #08f; }
  .right { display: flow-root; /* BFC 不与浮动元素重叠，自动占据剩余宽度 */ background: #eee; }
</style>
<div class="left"></div>
<div class="right">右侧自适应文字……</div>

<!-- 例 3：清除浮动 / 高度塌陷 —— 父元素加 flow-root，高度恢复正常 -->
<style>
  .parent { display: flow-root; } /* BFC 会把浮动子元素算进高度 */
  .float-box { float: left; width: 100px; height: 100px; background: #f80; }
</style>
<div class="parent">
  <div class="float-box"></div>
</div>
```

- 追问：`overflow: hidden` 触发 BFC 有副作用（裁掉溢出内容、无法做下拉溢出菜单），**`display: flow-root` 是无副作用的现代首选**。

## 4. 清除浮动的方案

- 浮动的问题：子元素 `float` 脱离文档流，父容器高度塌陷

- 方案

  - display: flow-root

    ```
    .father {
      display: flow-root;
    }
    ```

  - 伪元素 clear: both（传统工程最常用）

    ```
    .father::after {
      content: "";
      display: block;
      clear: both;
    }
    
    ```

  - 父容器开启 BFC（overflow 系列）

    ```
    .father {
      overflow: hidden;
    }
    ```

  - 空标签 clear（不推荐）

    ```
    <div class="father">
      <div class="float-item"></div>
      <div style="clear: both;"></div>
    </div>
    
    ```

## 5. position 的属性有哪些，区别是什么

- `static` 默认，正常文档流；
- `relative` 相对自身原位置偏移，保留占位；
- `absolute` 相对于最近非 static 定位祖先定位，脱离文档流；
- `fixed` 相对视口，脱离文档流；
- `sticky` 粘性定位，滚动到阈值前是相对，达到阈值后固定，保留占位逻辑

## 6. 如何实现水平垂直居中

-  flex，父容器 `display:flex; justify-content:center; align-items:center`，最简单；
- grid，`place-items:center`；
- 绝对定位 + `transform: translate(-50%,-50%)`，宽高不定也能用；
- 绝对定位 + `margin:auto`；

## 7. Flex 布局了解过吗

- **容器属性**：
  - `justify-content`：主轴对齐（center / space-between / space-around）；
  - `align-items`：交叉轴对齐；
  - `flex-direction`：主轴方向（row / column）；
  - `flex-wrap`：是否换行；
  - `align-content`：多行时的整体对齐。
- **项目属性**：
  - `flex-grow`：放大比例，剩余空间怎么分，默认 0（不放大）
  - `flex-shrink`：缩小比例，空间不够时收缩权重，默认 1（可缩小）
  - `flex-basis`：主轴方向基准尺寸，替代 width/height 优先，默认 `auto`
  - flex 简写：`flex: grow shrink basis`
    - `flex: 1` 等价 `1 1 0%`，均分剩余空间（高频）
  - `align-self`：单独控制该项目交叉轴对齐，覆盖 `align-items`
  - `order`：排序，数值越小越靠前，默认 0

## 8. 两栏 / 三栏布局（左右固定、中间自适应）

- **Flex（现代默认解）**：
  ```css
  .box { display: flex; }
  .left, .right { width: 200px; }
  .center { flex: 1; }
  ```
- **Grid**：`grid-template-columns: 200px 1fr 200px`。
- **浮动 + BFC**：左右浮动定宽，中间 `overflow: hidden` 触发 BFC 不与浮动重叠（中间在 DOM 中放最后）。
- **圣杯 / 双飞翼（传统考点，说得出原理即可）**：
  - 共同点：三栏都 float，左右用**负 margin**拉到与中间并排；
  - 区别：中间内容防遮挡的处理——圣杯用父容器 padding + 左右 relative 回位；双飞翼在中间栏内再套一层 div 用 margin 腾空间；
  - 追问价值：为什么中间栏 DOM 要写在前面——**重要内容优先加载/渲染**（也是圣杯双飞翼存在的初衷）。

## 9. 回流与重绘

- 回流（重排）是元素几何尺寸、位置发生变化，浏览器重新计算布局；
- 重绘是外观样式改变，不影响布局，只重新绘制像素。
- 回流一定伴随重绘，重绘不一定回流。
- 尽量减少频繁 DOM 操作，批量修改、用 transform 做动画，避开主线程开销

## 10. transition 与 animation 的区别

- `transition` 是过渡，需要触发条件，只能从一个状态到另一个状态；
- `animation` 是关键帧动画，不需要触发，可设置多段状态、循环、延迟、播放方向，自由度更高。

## 11. 常见的 CSS 布局单位

- **px**：固定像素（CSS 像素，受 DPR 影响映射物理像素）。
- **%**：相对**祖先元素**（个别相对自身：translate、border-radius）。
- **em**：相对**自身或父元素**的 font-size（嵌套会复利，慎用）。
- **rem**：相对**根元素** html 的 font-size——移动端适配主力的原因：全局只有一处基准。
- **vw / vh**：相对**视口**宽/高（100vw = 满宽）；vmin/vm 取小/大边。
- 追问：vw 与 % 的区别——% 相对祖先，vw 恒相对视口（父级多窄都不影响）；100vh 在移动端地址栏收展时会跳变，可用 `100dvh`（dynamic viewport height）。

## 12. 物理像素、逻辑像素与像素密度（DPR）

- **物理像素**：设备出厂即固定的发光单元数（iPhone 6/7/8 为 750×1334）。
- **逻辑像素（CSS 像素）**：开发时写的 px（同机型为 375×667）——`window.innerWidth` / 设计稿视角。
- **DPR（devicePixelRatio）**= 物理像素 / 逻辑像素（该机型 = 2）。
- **为什么需要 @2x/@3x 图**：1 个 CSS 像素对应 2~3 个物理像素，1x 图被拉伸到多倍屏会模糊——提供 2x/3x 资源保证一个图片像素至少对应一个物理像素。

## 13. 如何解决 1px 问题

- **原因**：CSS 的 1px 在 DPR=2 的屏上用 2 个物理像素渲染，视觉偏粗——CSS 像素 ≠ 物理像素。

- **方案**：
  
  - transform 缩放（业务首选）
  
    - DPR=2 时 scale 0.5；DPR=3 时 scale (1/3)，可以通过 JS 读取 `window.devicePixelRatio` 动态设置
    - 优点：效果稳定；缺点：要处理四边、圆角会麻烦一点
  
    ```
    .border-1px {
      position: relative;
    }
    .border-1px::after {
      content: '';
      position: absolute;
      left: 0;
      top: 0;
      width: 200%;
      height: 200%;
      border: 1px solid #333;
      transform: scale(0.5);
      transform-origin: 0 0;
      pointer-events: none;
    }
    
    ```
  
  - viewport 方案（旧方案，现在少用）
  
    直接缩小整体视口，代价很大：页面整体缩放，很多布局、点击、第三方组件容易出问题，不推荐新项目
  
    ```
    <meta name="viewport" content="width=device-width, initial-scale=0.5, maximum-scale=0.5, minimum-scale=0.5">
    
    ```

## 14. 如何判断元素进入可视区域

- **传统方案（getBoundingClientRect / 偏移量计算）**：
  - `rect.top < window.innerHeight && rect.bottom > 0` 即在视口内（比 offsetTop+scrollTop 组合更直接）；
  - 缺点：scroll 事件高频触发，需节流。
- **IntersectionObserver（现代首选）**：
  - 异步观察交叉状态，不阻塞主线程、不监听 scroll；
  - `new IntersectionObserver(entries => {...}).observe(el)`，`entry.isIntersecting` 判断可见；
  - 应用：图片懒加载、曝光埋点、无限滚动。
