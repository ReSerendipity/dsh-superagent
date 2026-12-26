# 026 本地交付：默认模式、开箱即用与不再提供 GitHub 模式

> **结论先行（2026-12-26）**：本地（local）现在是唯一的交付模式，也是默认值。新装不需要 GitHub 账号、`gh`、仓库名，也不需要 profile 补丁：本地收件目录随默认 bundle 启用，默认准入名单包含它的本机发送者 `local`，默认的交付是在工单分支上的一次本地提交。原先的 GitHub 交付模式（探测 GitHub 账号、用 `gh` 推分支并开 PR）已从默认部署里移除。同一总管对话派出的工单仍归入该主对话专属的共享工作区；worker 的最终结果原样回投主对话，不再限长。

## 1. 默认开箱即用

| 对象 | 默认 | 说明 |
|---|---|---|
| 交付 | 本地提交 | `mode` 仍是可接受的兼容键，但不再选择路线：`machineOf` 总是给出 `local` |
| 事件源 | 本地收件目录（inbox） | `cordis.patch.yml` 不再插入 `dsh-superagent-github`，`dsh-superagent-inbox` 不再 `disabled` |
| 收件目录 | `<stateDir>/inbox` | 面板 设置 → 来源 可改目录和轮询间隔，不必写 profile 配置 |
| 准入 | `inbox.allowed = [{ id: 'local', name: '本机' }]` | `PolicyConfigSchema` 的默认值；明确请求直接通过 gate，不再需要手工加白名单 |
| 工作区 | `executionRoot/<工单短名>`；总管对话派出的工单为 `executionRoot/chats/<安全化 chatSession>-<hash>` | 内置本地工作区、无远端；`prepare` 非空时仍由操作员的配方接管 |
| 群聊（可选） | 飞书 Source 默认关闭 | 启用后照常独立解析机器人 CLI；不依赖 GitHub |

默认状态下的最小流程：装插件 → 把 `.md` 放进 `<stateDir>/inbox/` → 评估与执行 → `done/` 下的回信文件。`dsh-superagent-github` 不再出现在默认 bundle 或包导出中；旧 profile 里残留的该补丁与 `mode` 键不会阻止启动（补丁按 DSH 的正常规则报告未找到并跳过），已有数据不清空。

## 2. 内置本地工作区

判据是 `mode === 'local'` 且 `executor.prepare` 为空白；默认就是 local，所以干净安装直接走内置路径：

1. `git init -b main`
2. 仓库级占位身份 `dsh-superagent <superagent@localhost>`
3. `main` 上一个空基座提交
4. `checkout -b agent/<工单短名>`

不变量：

- **无远端**：命令集里没有 `remote` / `push` / `clone`，本地交付不是靠纪律保证，是构造保证。
- **占位身份**：满足 worker 的 `user.useConfigOnly`，不借用操作员自己的 git 身份，也不会到任何远端。
- **默认值**：`Config.mode` 默认 `local`；旧的 `mode: github` 被接受但忽略，`dsh-superagent` 启动时记一条警告。
- **共享工作区**：同一个总管对话通过 `chat_dispatch` 派出的工单一律放进 `executionRoot/chats/<chatDirectoryName>`（48 字符以内的安全前缀 + `-` + chat Session 的 12 位 SHA-256）。不同主对话的目录不同；并发的首次启动共用一次目录准备；工作区已有名字不被覆盖，默认名字按其主对话标题更新。普通收件目录/飞书工单仍各有独立目录。

内置路径产出的是自包含仓库（一次提交里是整份工作成果），人工可 `git show` / `cherry-pick` 拿回自己的仓库；要对着自己的代码改，仍可在 设置 → 执行 把 `prepare` 指向本地 worktree 配方。

## 3. 被移除的 GitHub 模式

- `Setup.resolve()` 在正常部署里不会再走 `resolveDeployment` / `gh` 探测：`machineOf` 总是返回 `local`。GitHub 账号、CLI 与仓库设置不再是任何流程的前置。
- 默认 bundle 去掉 `dsh-superagent-github`，包导出去掉 `./github-watch`，构建不再产出该入口。
- `mode: local` / `mode: github` 都保留为兼容配置值，但值不再生效；未知值仍被拒绝。
- 本地模式顺带补上可选的飞书机器人解析（原先只在 GitHub 分支里做过）。
- GitHub 事件源的源码与历史测试仍留在仓库中（迁移与 legacy 数据仍会读取它们）；它们不随默认 bundle 安装，也不在包导出里。数据模型 `src/core/**` 未改。

### 升级影响与回滚

- 新装：无需任何 profile 改动；安装即用。
- 已有 GitHub 模式的部署：升级后不再轮询仓库、不再推分支或开 PR；原来的 `sources.github` 数据保留，但对应 Source 插件不再加载（面板显示「插件未安装」）。若需要恢复，只能回退到上一版本；本版不提供把 GitHub 模式重新打开的开关。
- 已有本地部署：`stateDir`、`orchestrator.sqlite`、工单、Session 与工作区都不迁移、不重写；已有的 `mode: local`、`dsh-superagent-inbox`、`allowed = local` 配置继续有效。
- 本地数据回滚：内置本地工作区只是普通 git 仓库；删除目录无额外残留。数据库与设置回滚到上一版本仍可读（只读不涉及的 GitHub 字段原样保留）。

## 4. 验证

- `tests/local-workspace.spec.ts`：默认判据、命令集、真实 git 运行（分支名、基座提交、无远端、占位身份、后续 `commit -s` 带 `Signed-off-by: dsh-superagent <superagent@localhost>`）；`chatSessionOf` / `chatDirectoryName` / 共享目录与 `ticketExecution` 的归属。
- `tests/runtime.spec.ts`：同一总管对话的两个任务共享同一专属目录，另一个对话的目录不同；团队角色、内置本地工作区与启动路径仍通过。
- `tests/policy.spec.ts`：全新设置默认放行本机 inbox 发送者；其他 Source 不会因此获得该发送者。
- `tests/bundle-patch.spec.ts`：默认 bundle 只有本地收件目录（与默认关闭的飞书），没有 `dsh-superagent-github`，inbox 未被禁用。
- `tests/chat-router.spec.ts` / `tests/tools.spec.ts`：完整结果原样回投（不再 600/400 字截断，旧 `brief` 设置项读作 `full`）。

## 5. 不在本批

- 不删除 `src/sources/github*.ts` 及其历史测试；也不做 schema 级的数据迁移。
- 不把总管模式默认打开（仍由 设置 → 总管模式 的一个开关启用）。
- 不触碰本地交付的 push/PR 路径（本地模式构造上就没有远端）。
