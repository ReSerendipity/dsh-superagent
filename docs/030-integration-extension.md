# 030 接入与扩展

本文给开发者和集成者一份可执行地图：先说明仓库分层，再列出入口与命令，最后说明如何新增来源、提示词和声明式设置，以及工单重试的幂等语义。领域模型的完整规则见 [001](001-domain.md)，执行规则见 [003](003-execution.md)，提示词规则见 [004](004-prompts.md)，模块索引见 [007](007-architecture.md)。

## 1. 仓库分层

```text
dsh-superagent/
├─ src/
│  ├─ core/          上游领域引擎；Trigger/Thread/Decision/Ticket/Assignment 状态机，禁止本仓改写
│  ├─ sources/       GitHub、飞书、本地 inbox 的来源适配、轮询、频道回贴
│  ├─ executor/      每工单一个 worker Session/工作目录，启动、投递、停止、恢复
│  ├─ infra/         子进程、环境变量、路径、CLI、锁与健康等平台能力
│  ├─ app/           Runtime 组合根、Store、Effects、Outbox、HTTP、Sessions、提示词与设置
│  ├─ client/        React 管理面板
│  └─ index.ts       插件入口；装配 Machine 与 Runtime
├─ lib/              tsdown 构建产物；git 安装直接使用，禁止手改
├─ schema/           声明式设置的 JSON Schema 与示例；Schema 由代码生成
├─ prompts/          内置角色/流程提示词、团队默认段、风格预设
├─ skills/           打包给 Agent 的 GitHub/飞书操作技能
├─ tests/            领域、来源、运行时、并发、HTTP、安全边界和发布契约测试
├─ scripts/          构建辅助、Schema 导出、发布检查、服务管理
└─ docs/             设计与操作文档
```

依赖方向以 `src/core` 为最底层；`src/app` 负责组合，不承载领域规则；`src/sources` 只通过 `SourceHost/SourceContext` 与编排器交互；`src/client` 只通过 HTTP API 访问宿主服务。

## 2. `lib` / `schema` / `prompts` 的职责边界

| 目录 | 权威来源 | 何时生成/修改 | 注意 |
| --- | --- | --- | --- |
| `lib/` | `src/` + `tsdown.config.ts` | 改源码后运行 `pnpm build` | 入库产物；CI 会检查与新鲜构建一致 |
| `schema/` | `src/policy.ts` 的 `SettingsSchema` + `src/app/config-schema.ts` | 改设置字段后运行 `node --experimental-transform-types scripts/export-settings-schema.ts` | 不手改 Schema；`tests/config-schema.spec.ts` 比对现场生成结果 |
| `prompts/` | 仓库内 Markdown 资产 | 改内置行为文本、团队默认段或预设时直接改 | `Prompts` 负责版本、覆盖、占位符校验与组装；提示词不能替代代码权限 |

`prompts/` 内部分三层：

1. **内置固定段**：`shared.md`、`orchestrator.md`、`worker.md`、`subscriptions.md`、`replies.md`、`dispatch.md`、`work.md`、`admission.md`、`handoff*.md`。
2. **团队默认段**：`team/{communication,scope,delivery}.md`，团队可编辑并形成不可变版本。
3. **风格层**：`presets/{brief,evidence,result}/`，只改变表达风格；安全与交付底线由 `src/app/prompt-presets.ts` 统一附加。

## 3. 关键入口

| 入口 | 作用 |
| --- | --- |
| `src/index.ts` | Cordis 插件入口，解析 `stateDir/mode/configPath` 并启动 `Runtime` |
| `src/app/runtime.ts` | 组合根：锁、Store、Setup、Engine、Sources、Effects、Outbox、Sessions、Executor、HTTP |
| `src/core/engine.ts` | 领域命令唯一入口；所有状态变更在同步事务内完成 |
| `src/sources/kind.ts` | 新事件源需要实现的 `SourceKind` 契约 |
| `src/sources/registry.ts` | 来源注册、配置校验、Scope、Channel 与环境变量路由 |
| `src/executor/dsh.ts` | 工单 worker 生命周期与并发槽位 |
| `src/app/http.ts` | 回环管理 API；要求 Host、Origin 和 `x-orchestrator-request` 检查 |
| `src/app/prompts.ts` | 提示词版本、覆盖、占位符与组装 |
| `src/app/config-schema.ts` | 从 `SettingsSchema` 生成声明式 JSON Schema |
| `tsdown.config.ts` | Node ESM、浏览器 CJS 面板与类型声明构建 |

## 4. 构建、运行与测试

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm vitest run
pnpm build
pnpm exec vitest run tests/ticket-retry.spec.ts tests/http.spec.ts tests/runtime-concurrency.spec.ts
node --experimental-transform-types scripts/export-settings-schema.ts
pnpm release:check --skip-online
```

- Node 要求 `^22.19.0 || >=24`；DeepSeek Harness 要求 `>=0.2.1-alpha.2 <0.3.0`。
- `pnpm build` 会重建 `lib/`；改 `src/**` 后必须把产物纳入同一变更。
- `release:check --skip-online` 的跳过项结论是 `NOT VERIFIED`（exit 2），不是发布就绪。
- 运行由 DeepSeek Harness 宿主加载插件；仓库本身不是独立服务。管理 API 仅在 `127.0.0.1` 上注册。

## 5. 接入

### GitHub

1. 为智能体准备独立 GitHub 账号与最小权限 token，使用该账号的 `GH_CONFIG_DIR`；不要把 token 写进仓库或声明式设置。
2. 在插件 GitHub Source 配置 `repository` 与 `cli`，保存时 Setup 会核验账号和 push 权限。
3. 在策略名单加入允许发起工作的 GitHub 账号。
4. 按需打开 Issue、PR、评论或 CI 观察；未打开的观察项仍可由 @ 通知触发。

GitHub 来源使用 `gh api` 轮询，不是 Webhook，因此没有本项目自建的 Webhook 签名面；GitHub API 认证由 `gh` 凭据层承担。

### 飞书

1. 使用独立机器人和 `lark-cli` 配置，严格模式必须是 `bot`。
2. 在飞书 Source 配置 CLI、监听群和私聊策略。
3. 把允许发起工作的 `open_id` 加入策略名单；需要自动同步时可指定同步群。

App Secret 由 `lark-cli` 的凭据存储管理，插件配置只保存 CLI 路径与非秘密标识。

### 本地 inbox

设置 `mode: local`，关闭 GitHub Source，启用 inbox Source，并在策略名单加入 `actor`。放置稳定的 `.md` 文件后，来源会先归档不可变快照再进入 Trigger → Ticket → Worker → 回信文件链路。

## 6. 工单重试与幂等

重试只适用于开放工单，且当前是 `failed`、`blocked`（没有更新的人工消息）或输入投递失败。重试会结束旧 Assignment 并创建一个新 Assignment。

HTTP：

```http
POST /orchestrator/api/tickets/<ticket-id>/retry
Idempotency-Key: github-123-retry-1
```

同一工单、同一键的重复请求返回首次的 `retry_id` 与 `assignment_id`，`reused: true`，不会创建第二个 Assignment。键允许 1–200 个字母、数字、点、下划线、冒号或连字符。主 Session 工具 `orchestrator_ticket_retry` 使用可选字段 `retry_key`，语义相同。

幂等记录与 Assignment 创建在同一个 SQLite 事务中写入；未提供键时保留原有重试行为。该键只去重重试请求，不替代 GitHub marker、飞书 idempotency key 或 AgentDelivery 的消息幂等。

## 7. 扩展一个新来源

1. 在 `src/sources/` 实现 `SourceKind`：`kind/schema/fields/health` 必填，按需实现 `scope/channel/threadContext/policy/environment`。
2. 为来源生成稳定 Trigger ID；相同事件重放必须得到相同 ID。
3. 通过 `ctx.orchestrator.sources.register(kind)` 注册，并返回注销 disposer。
4. 在 `cordis.patch.yml` 增加可选插件入口；需要独立 npm 子路径时同步 `package.json` 的 `exports/files` 和 `tsdown.config.ts`。
5. 在 `src/app/resources.ts` 增加来源上下文读取资源；在 `src/app/execution-environment.ts` 注入非秘密执行变量。
6. 补来源单测、Runtime E2E、健康/失败/重放/回复测试，并更新本文与 [007](007-architecture.md) 的模块/测试表。

不要直接让来源写 Ticket 或调用 Executor；统一走 `SourceContext.receive/bindThread/threadClosed/notify`。不要改 `src/core/**`；若上游缺少所需领域语义，先在上游实现或提出可回退的补丁方案。

## 8. 扩展提示词与设置

- 新增团队可编辑段：同时改 `TEAM_SECTIONS`、`TEAM_HEADINGS`、默认提示词、面板表单与测试。
- 新增内置固定段：在 `PART_KEYS`、`builtInParts` 和 `promptParts` 注册，并保留所需占位符。
- 新增设置字段：改 `SettingsSchema` 与声明式合并逻辑，重新导出 JSON Schema，并补 Schema/配置/面板测试。
- 新增执行变量：只能放非秘密值；凭据继续由 `gh`/`lark-cli` 隔离存储。
