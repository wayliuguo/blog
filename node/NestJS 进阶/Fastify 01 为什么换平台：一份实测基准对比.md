# Fastify 01 为什么换平台：一份实测基准对比

「换 Fastify」不该是信仰，该是一份压测报告。本篇用**同一个业务模块、同一台机器、同一份压测参数**把 Express 和 Fastify 各压一轮，把数据摆出来，再决定要不要换、换了值不值。

> 本篇与后两篇（02 同一份业务换适配器 / 03 迁移坑实录与生产化）构成「切换 Fastify」三部曲。基准脚本摘自配套工程 `code/advanced-lab2/src/08-benchmark.ts`（运行 `npm run 08bench`），实测数据来自本机真实运行。

## 基准脚本：公平比较的三个前提

压测要公平，得先锁死变量。脚本用 **同一个 `PingController`** 挂到两个平台上：

```ts
@Controller()
class PingController {
    @Get('ping')
    ping() {
        return { ok: true }
    }
}

@Module({ controllers: [PingController] })
class BenchModule {}
```

三个公平前提：

1. **业务代码零差异**——两个平台装的是同一个 Module，差异只在适配器；
2. **压测参数一致**——`autocannon` 固定 100 连接、5 秒时长；
3. **随机端口**——两边都 `listen(0)`，避免端口复用影响连接复用状态。

```ts
const CONNECTIONS = 100
const DURATION = 5

async function bench(label: string, app: any) {
    const port = portOf(app)
    const result = await autocannon({
        url: `http://127.0.0.1:${port}/ping`,
        connections: CONNECTIONS,
        duration: DURATION
    })
    console.log(
        `  ${label.padEnd(8)} ${Math.round(result.requests.average).toLocaleString('en-US')} req/s` +
            `   latency avg ${result.latency.average} ms / p99 ${result.latency.p99} ms` +
            `   吞吐 ${(result.throughput.average / 1024).toFixed(1)} KB/s`
    )
    return result
}
```

## 实测结果

本机（Windows，Node 22）真实运行输出：

```
=== autocannon GET /ping · 100 连接 · 5 秒 ===
  Express  http://127.0.0.1:62822/ping
  Fastify  http://127.0.0.1:62823/ping

  同一个 PingController 返回：{"ok":true}

  Express  2,083 req/s   latency avg 47.85 ms / p99 115 ms   吞吐 498.3 KB/s
  Fastify  4,102 req/s   latency avg 24.02 ms / p99 53 ms   吞吐 728.8 KB/s

  Fastify / Express = 1.97 倍
```

读数要注意三件事：

| 指标 | Express | Fastify | 怎么理解 |
| --- | --- | --- | --- |
| **req/s** | 2,083 | 4,102 | 纯 JSON 端点的极限吞吐差 **~2 倍** |
| **latency avg** | 47.85ms | 24.02ms | 100 并发下平均响应时间减半 |
| **latency p99** | 115ms | 53ms | **尾部延迟差距更大**——影响用户体感的是 p99，不是平均 |
| 吞吐 | 498 KB/s | 728.8 KB/s | Fastify 的 JSON Schema 序列化输出更紧凑 |

**p99 比 avg 更值得关注**：平均差 2 倍看起来不错，但 p99 从 115ms 降到 53ms 意味着「最不幸运的那 1% 用户」的等待时间腰斩——高并发网关的 SLA 都是按 p99/p999 承诺的。

## 性能差距从哪来

| 来源 | Express | Fastify |
| --- | --- | --- |
| 路由匹配 | 全量正则/路径遍历 | **radix tree**（前缀树一次定位） |
| 序列化 | `JSON.stringify` 每次全量反射 | **JSON Schema 编译后的专用序列化函数** |
| 中间件模型 | 线性链，每个请求走完整链 | **hook 阶段模型**，按需挂载 |
| 请求解析 | body-parser 逐层适配 | 内置 parser，零包装 |

Fastify 官方口径的「快 2-3 倍」指的是裸框架对裸框架；套上 NestJS 后差距收窄（Nest 的路由解析、守卫、管道是共享开销），本机实测 **1.97 倍** 正是「带 Nest 全家桶」的真实倍数。你拿到的数字取决于业务复杂度：路由越多、中间件越厚，框架层差异占比越大。

## 换不换：一张决策表

| 场景 | 建议 |
| --- | --- |
| 网关/高并发 JSON 服务，p99 是硬指标 | **换**——差距最大、迁移成本最小（见 02 篇） |
| CRUD 业务，QPS 上千已是流量明星 | 可换可不换——先把缓存（协作平台 04）和索引做好 |
| 重度依赖 Express 生态中间件（passport 系、session 系） | **不换**——迁移成本大于收益（03 篇展开） |
| 团队没人写过 Fastify | 做个 spike（02/03 篇就是清单）再立项 |

一句话：**Fastify 不是银弹，它买的是「框架层开销」，你的业务开销不变**。如果瓶颈在数据库、在外部 API、在锁，换框架一分钱都省不下来。

## 怎么复现

```bash
cd code/advanced-lab2
npm run 08bench
```

依赖只有 `@nestjs/platform-fastify` 与 `autocannon`。建议在**关闭其它大进程**的窗口跑（本工程跑压测时聊天服务还开着，数字略保守），跑三轮取中位数更稳。

## 小结

- 同一份业务、同一参数实测：Express 2,083 req/s vs Fastify 4,102 req/s = **1.97 倍**，p99 从 115ms 降到 53ms。
- 差距来自路由树、Schema 序列化、hook 模型三层框架开销；带 Nest 后收敛到 ~2 倍。
- 决策看瓶颈在哪：框架层开销占大头才值得换；换的连带成本（中间件生态、迁移坑）在 03 篇算账。

下一篇：换适配器到底要改几行？——`FastifyAdapter` + `NestFastifyApplication` 泛型，CORS/静态资源/文件上传的平台专属写法，以及「业务代码一行不动」的边界在哪。
