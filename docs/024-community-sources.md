# 024 接入社区 Source 与面板/CLI 分工（2026-11-06 实测）

> 这份文件回答两件事：**别人的 Source 插件能不能直接装到我们这版上**，以及**同一个诊断该看面板还是看 CLI**。第一条是实测结论（含一次失败的自研接缝尝试），第二条是现状对照。

## 1. 社区 Source 用的是哪个接缝

抽样 `Shuai-S/dsh-superagent-relay`（队列型 Source）的源码：它 `inject: ['orchestrator']`，然后

```ts
ctx.effect(() => orchestrator.sources.register(relayKind))
const source = orchestrator.context(relayKind)
source.report('relayQueue', { state: 'error', detail: … })
```

也就是说它期待一个名为 **`orchestrator` 的服务**，上面挂着 `sources.register(kind)` 与 `context(kind)`。这是那个生态自己约定的接缝，官方原型并没有它。

## 2. 本版本的现状：接不上，且我们试过

| 事实 | 证据 |
|---|---|
| 我们**不提供** `orchestrator` 服务 | `grep -rn "provide('orchestrator'" src` 无命中 |
| 但我们的 `SourceContext` **已经具备**社区 Source 需要的成员 | `src/sources/host.ts` 的 `SourceContext` 含 `state`、`threads`、`notify`、`report`、`receive`、`config`、`deployed` |
| 直接装社区包的源码仓库装不起来 | `dsh-superagent-relay` 仓库只有 `src/`，没有 `lib/`，npm 上也没有该包 → `main` 指向的入口不存在 |
| 自建接缝的尝试**失败并已回退** | 见下 |

**失败的那次尝试**：在 `src/index.ts` 里 `ctx.provide('orchestrator', runtime.orchestratorSurface)`（`sources` + `context`），并用一个最小探针插件（同样的 `inject: ['orchestrator']`、注册一个 `probe` kind、上报 `probeCheck`）在一次性 profile 里验证。结果：

- 探针：`probe-source (probe-source): pending (waiting for service: orchestrator)`；
- 我们的插件：`Error: service "orchestrator" has been registered at <dsh-superagent>`——Cordis 把插件 apply 了两次（两个同名 fiber），第二次 `provide` 与第一次冲突，**异常把整个插件带崩**，连管理 API 都 404。

把 `provide` 从 `ctx.effect` 里移出、改成"已存在则 `reflect.set`"后仍然冲突（第二个 fiber 的 `ctx.get` 看不到第一个 fiber 的注册），说明问题在生命周期而不在写法。**继续硬接就要动 Cordis 的加载时序，风险高于收益，因此回退**，`src/index.ts`、`src/app/runtime.ts` 与测试均已还原，全量 1202 测试通过。

## 3. 今天想加 Source，正确做法是什么

按 `docs/008-cookbook` 的 `SourceKind` 契约**把 kind 做进 bundle**（我们自己的 `inbox` 就是这么加的），而不是外挂一个服务：

1. 新建 `src/sources/<name>.ts`，实现 `schema/fields/health/scope/channel/threadContext/policy/environment`；
2. 在 `src/sources/registry.ts` 或 bundle 入口注册，`cordis.patch.yml` 里加一个可禁用的插件条目；
3. 若需要新事件源常驻，再加一个 `watch` 循环（参考 `src/sources/inbox.ts`）；
4. 加契约测试与 `docs/021` 证据行。

**低成本替代**：大多数"接入一个聊天平台/队列"的需求，可以直接投本地收件目录（`mode: local` + `inbox`）——不新增第三方代码，也不需要第二个账号。

## 4. 面板与 CLI 的分工（同一件事看哪里）

| 诊断 | 面板 | CLI |
|---|---|---|
| 是否就绪 / 待配置 | 概览「待处理工单」+ 设置页的来源状态 | `status` 退出码 **3** = 等待 setup |
| 某个部件报错 | 来源页每栏状态、组件页「异常」 | 退出码 **2** = 有部件报错（重启不解决） |
| 后端没跑 | 窗口打不开 / 失败页 | 退出码 **1** = 没跑/双开/无响应 |
| 一切正常 | 概览数字 + 各页可操作 | 退出码 **0** |
| 一次性故障记录 | 无（只有当前状态） | `%APPDATA%\Superagent\watchdog\watchdog.log`、`alerts.log` |
| 后端原始 stdout | 无 | 启动日志（带 token 的 URL 只在这里） |

**已知差异（0.3.0 已补）**：面板现在在「这个面板是什么」下方给出**一行运行判读**，把 setup 问题与实时故障折叠成和 CLI 退出码同义的结论：
- `等待配置` ↔ CLI **3**
- `部件报错` ↔ CLI **2**（重启不解决）
- `处理已暂停`（CLI 仍报 0/2，面板额外说明）
- `正常` ↔ CLI **0**

`未运行`（CLI **1**）**无法在面板里表达**——能看到这个面板就说明后端在跑；这一行文字里也写明了这点。判据：面板测试断言同一份状态渲染出 `运行判读：部件报错`，且 `verdictOf()` 对四种输入分别返回 `setup/broken/paused/ok`（`tests/panel-overview.spec.tsx`）。
