# DSH-Superagent

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Upstream](https://img.shields.io/badge/upstream-dsh--superagent--prototype-0969da)](https://github.com/deepseek-ai/dsh-superagent-prototype)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20%C2%B7%20macOS%20%2F%20Linux%20%E9%80%82%E9%85%8D%E8%BF%9B%E8%A1%8C%E4%B8%AD-lightgrey)](#安装)
[![Node](https://img.shields.io/badge/node-%5E22.19.0%20%7C%7C%20%3E%3D24-3fb950)](#安装)

> **DSH-Superagent 是 DeepSeek Harness 的一个非官方插件**：把本地收件目录或可选的飞书群聊事件，变成在上下文隔离的 DSH 会话里执行的工单，并把结果原样回投到原处。默认本地模式、开箱即用：不需要 GitHub 账号、`gh` 或仓库配置。
>
> **非官方产品**：上游代码与设计由 DeepSeek Harness Team 以 MIT 授权，本仓新增部分同样以 MIT 发布；归属与分工见 [NOTICE](NOTICE)。
> 治理规范：[ReSerendipity/.github/governance](https://github.com/ReSerendipity/.github/tree/main/governance)

**本地优先社区版（fork）**：本仓库从 [ReSerendipity/dsh-superagent](https://github.com/ReSerendipity/dsh-superagent) fork，由 jeffwu-1999 维护。它在原版基础上默认本地交付、移除 GitHub 交付模式、精简配置、原样完整回传子智能体结果，并让同一主会话派出的子智能体共享专属工作区。不是 DeepSeek 官方产品。

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。

## 安装

**从 GitHub 安装（当前可用）**：本 fork 的 `main` 分支随仓库携带已构建的 `lib/`。

```powershell
dsh plugin --profile web add "github:jeffwu-1999/dsh-superagent"
```

等价写法：`dsh plugin --profile web add "git+https://github.com/jeffwu-1999/dsh-superagent.git"`。`dsh plugin add` 把 spec 原样交给 pnpm，锁文件会记下解析到的具体 commit。要锁定某次构建，可在地址末尾加 `#<40 位 commit>`。

**npm 渠道（等待首次发布）**：本 fork 使用独立包名 `dsh-superagent-local`，不会覆盖 ReSerendipity 的 `@reserendipity/dsh-superagent`。发布后，在应用里「插件 → 添加插件」填 `dsh-superagent-local`，或运行：

```powershell
dsh plugin --profile web add dsh-superagent-local
```

在 npm 发布前此命令会返回 404，请使用上面的 GitHub 命令。`package.json` 的 `repository` 指向本 fork，`publishConfig.access` 为 `public`、registry 为 `https://registry.npmjs.org/`。如果刚发布的版本未满 pnpm 11 默认的 1 天 `minimumReleaseAge`，请显式写版本：`dsh plugin --profile web add dsh-superagent-local@<version>`。

要求 Node `^22.19.0 || >=24`、DeepSeek Harness `>=0.2.1-alpha.2 <0.3.0`；当前实测环境为 Windows 10/11 + DSH `0.3.0-rc.2`。一个 `stateDir` 只允许一个后端（锁保护）。

**平台路线：** 三平台 CI 已全绿。Windows 10/11 保持 Tier 1（已完整验证）；Linux 按 Tier 2 记录（端到端未验证）；macOS 保持 Tier 3（CI 仅覆盖 Node 测试层，真机未验证）。bundle 未设平台门槛，三个平台均可安装；对外口径仍是「适配进行中」。唯一权威的支持等级与差异台账见 [docs/028-platform-support.md](docs/028-platform-support.md)。

**装完还要做一步？0.1.5 起不用了。** `stateDir` 现在是可选项：不配置时插件按 profile 派生独立目录 `<DSH home>/state/<profile>-superagent`（名为 `superagent` 的 profile 沿用历史的 `state/superagent`），「一个 `stateDir` 只允许一个后端」（`<stateDir>.lock`）的锁隔离语义原样保留，新装即用。要把状态目录放在别处（自定义位置、迁移旧数据、多实例）时，再在 `%USERPROFILE%\.dsh\profiles\<profile>\cordis.patch.yml` 显式覆盖：

```yaml
- id: dsh-superagent
  config:
    stateDir: C:/Users/<you>/.dsh/state/superagent
```

显式配置优先于派生默认，所以既有部署不会挪动数据目录。可直接复制的完整示例见 [`examples/profile.cordis.patch.yml`](examples/profile.cordis.patch.yml)，它随包发出。

**默认本地模式，开箱即用。** 本地收件目录（inbox）随包启用，默认的准入策略允许本机发送者 `local`：把 `.md` 放进 `<stateDir>/inbox/` 就是一张工单，结果写入 `done/` 下的回信文件；交付是 `agent/<工单短名>` 分支上的一次本地提交（不 push、不开 PR），由人来合并（见 [`docs/026`](docs/026-local-delivery.md)）。

**GitHub 交付模式已移除**：不需要 GitHub 账号、`gh`、仓库名或 CLI 配置，`dsh-superagent-github` 也不再随默认 bundle 安装。旧 profile 里残留的 `mode` 仍被接受但不生效，`dsh-superagent-github` 补丁会被忽略；已有数据不清空。要改收件目录或轮询间隔，在面板 设置 → 来源 里改即可，不必写 profile 配置。

**市场信息**：分类「工作流与自动化 / 任务编排」；许可证 MIT。本地收件模式不需要外部服务；可选飞书机器人需要本机 Feishu CLI 与配置。执行器按设计拥有完整本机 OS 权限（操作者信任模型，不是沙箱）；详见 [SECURITY.md](SECURITY.md)。tarball、本地目录、独立 profile 与常驻服务见 [WINDOWS-SETUP.md](docs/WINDOWS-SETUP.md)。

![插件管理器「已安装插件」：DSH-Superagent 开关为启用](https://gcore.jsdelivr.net/gh/jeffwu-1999/dsh-superagent@main/docs/assets/readme-plugin-installed-20261108.png)

> **图**：插件管理器「已安装插件」列表中 DSH-Superagent 的开关为启用状态。
> **Figure**: in the plugin manager's installed-plugins list the DSH-Superagent switch is enabled.

## 它是什么

单个 Coding Agent 已经能干活，但工作单位仍是「一次会话」：并行推进多项工作时，人得手动切换、记住上下文。DSH-Superagent 把这类工作变成**可排队、可观察、可回信的工单**：一个收件目录连续产出工单，程序层准入与语义层评估决定哪些变成工单，每条工单在独立目录、上下文隔离的 DSH 会话里执行，完成后把分支与完整结果报回给你。

它遵循官方文章里的设计：Router 只分派不干活、Worker 隔离执行、程序与模型两级过滤、订阅直通、链式召回、外部控制回路。上游已实现的机制直接复用（例如异步子任务用 Harness 自带的 `subagent`）；与上游的逐项差异和跟随方法见 [WINDOWS-DELTA.md](docs/WINDOWS-DELTA.md)。

![执行页「进行中」：2 张执行中、2 张排队](https://gcore.jsdelivr.net/gh/jeffwu-1999/dsh-superagent@main/docs/assets/readme-tickets-20261108.png)

> **图**：执行页「进行中」显示 2 张执行中、2 张排队，执行器运行中（2/2）。
> **Figure**: the Execution tab shows two tickets executing and two queued with the executor running (2/2).

## 它能做什么

| 能力 | 说明 |
|---|---|
| **事件源** | 本地收件目录（丢 `.md` 即工单，开箱即启用）；可选飞书群聊。GitHub 事件源已随 GitHub 模式移除 |
| **判断** | 程序层准入（谁能触发、什么算请求）+ 语义层评估（含糊的消息交给模型，必要时来问你） |
| **执行** | 每个工单一个**上下文隔离**的 DSH 会话，在独立目录里干活；完成后把完整结果回传到原处（本地为回信文件） |
| **运营** | 面板实时看触发/评估/执行/健康；一行运行判读对应 CLI 退出码；Watchdog 与 Router 分片按需开启 |
| **总管模式（可选）** | 设置 → 总管模式：新建主对话只保留派发/只读工具，任务**强制**派给独立会话的执行器，避免上下文混在一个窗口里；同一主对话派出的工单共用一个专属工作区；右侧栏「总管任务」标签实时列出派出的工单（搜索、筛选、右键停止/重试、跳回发起派发的主对话），工单结束自动把**完整结果原样回投**（不截断）到主对话。可再配置**团队角色**：派单时指定具名角色，角色指令进入该 worker 的系统提示词、角色模型播种该会话，右栏卡片带角色徽标。默认关闭，详见 [`docs/027`](docs/027-chat-router.md) |
| **边界** | 插件运行期不依赖 WSL/tmux/Python；执行器按设计有完整 OS 权限——这是操作者信任模型，不是沙箱 |

![概览页：运行判读「正常」，过去 24 小时到达 6 / 接单 6，执行器 2/2](https://gcore.jsdelivr.net/gh/jeffwu-1999/dsh-superagent@main/docs/assets/readme-overview-20261108.png)

> **图**：概览页的运行判读为「正常（对应 CLI 退出码 0）」，过去 24 小时到达 6、已评估 6、接单或续做 6，待处理工单 0，执行器 2/2、排队 2。
> **Figure**: the Overview tab reports a normal run (CLI exit code 0): 6 delivered, 6 evaluated and 6 accepted or continued in the last 24 hours, 0 pending tickets, executors 2/2 with 2 queued.

## 第一次使用

1. **什么都不用配**：安装后默认本地模式；本地收件目录随包启用，默认准入名单包含本机发送者 `local`。不需要 GitHub 账号，也不需要写 profile 配置。
2. **交一张工单**：把 `.md` 放进收件目录（默认 `<stateDir>/inbox/`，面板 设置 → 来源 会显示实际路径），或在主面板用「派一张单」。明确请求由评估确认后成为工单。
3. **看执行与结果**：执行页看待处理工单；结果写进收件目录 `done/` 下的回信文件。需要介入时停止/继续。
4. **可选：总管模式**：设置 → 总管模式 打开后，新建的主对话只能用 `chat_dispatch` 把任务派给独立会话的执行器。同一主对话派出的工单共享一个专属工作区（`<executionRoot>/chats/<chat>-<hash>`）；工单结束后 worker 的完整结果会**原样**回投主对话，不截断、不摘要。
5. **可选：飞书**：在 profile 里启用 `dsh-superagent-feishu` 并配置机器人 CLI，见 [WINDOWS-SETUP.md](docs/WINDOWS-SETUP.md) 的飞书一节。

模式选择器里的 `dsh-superagent 执行器` 与 `dsh-superagent 主 Session` 是插件两个 Session 角色的专用 preset，**普通对话请选「标准模式」**——preset 行没有隐藏设置，名字不是功能开关，两个都必须保留（工单执行器与主 Session 按 id 引用）。

设置 → 来源 会显示本机收件目录的运行状态与 24 小时内的到达数。

面板第一个标签是**介绍**；第一次打开概览还会给一张三步卡（接来源 → 派一张单 → 看回信）。Watchdog 间隔与 Router 分片在 设置 → 执行 里，默认按需开启，设计与取舍见 [`docs/012`](docs/012-watchdog.md)、[`docs/017`](docs/017-independent-layer.md)。

![设置 → 执行：Watchdog 间隔 30 分钟、停滞判定 45 分钟、Router 分片 2](https://gcore.jsdelivr.net/gh/jeffwu-1999/dsh-superagent@main/docs/assets/readme-watchdog-20261108.png)

> **图**：设置 → 执行中执行器模型为 DSH 默认（`modelscope / Qwen/Qwen3.8-Flash-Next`），并行工单数 2、Watchdog 间隔 30 分钟、停滞判定 45 分钟、Router 分片数 2，以上设置已保存并生效。
> **Figure**: under Settings → Execution the executor model is the DSH default (`modelscope / Qwen/Qwen3.8-Flash-Next`), with two parallel tickets, a 30-minute Watchdog interval, a 45-minute stall threshold and two Router shards saved and in effect.

### 一条工单的样子

![工单详情：已完成，授权详情、订阅的线程，执行环境与标识为收起状态](https://gcore.jsdelivr.net/gh/jeffwu-1999/dsh-superagent@main/docs/assets/readme-ticket-detail-20261108-r1.png)

> **图**：一条已完成工单的详情——授权详情（触发原文、决定「接单」、范围、点名方式、策略版本（当时））、订阅的线程；执行环境、渠道与标识三栏保持收起，画面里不出现本机路径。
> **Figure**: the detail of one completed ticket — mandate details (original trigger, decision "accept", scope, addressing, policy version (at the time)) and its subscribed thread; the execution environment, channel and identifier rows stay collapsed, so no machine path appears.

![执行器会话最终回报：分支 agent/glossary-notes-b36e816a648e、该轮执行的提交](https://gcore.jsdelivr.net/gh/jeffwu-1999/dsh-superagent@main/docs/assets/readme-ticket-run-20261108.png)

> **图**：一条工单的执行器会话已完成（用时 1 分 46 秒）并回报：新增 `docs/notes/glossary.md`、分支 `agent/glossary-notes-b36e816a648e`、该轮执行的提交（提交信息带 Signed-off-by）、工作树干净，本地交付未推送、未开 PR。
> **Figure**: the executor session of one ticket completed (1 min 46 s) and reported back — it added `docs/notes/glossary.md`, committed on branch `agent/glossary-notes-b36e816a648e` with a Signed-off-by trailer, left a clean worktree, and delivered locally without pushing or opening a PR.

## 多实例

一个后端只服务一个 `stateDir`（锁保护）。需要多个上下文边界时开多个 profile / 多个 `stateDir`，各自独立重启。详见 [`docs/015`](docs/015-multi-instance.md)。

## English

**DSH-Superagent is an unofficial plugin for DeepSeek Harness.** It turns a local inbox directory, or an optional Feishu group chat, into tickets; each ticket runs in a context-isolated DSH session inside its own working directory, delivers a local commit on its ticket branch, and returns its full result where it came from. Local mode is the default and works out of the box without a GitHub account, `gh` or repository configuration.

It is built on the [deepseek-ai/dsh-superagent-prototype](https://github.com/deepseek-ai/dsh-superagent-prototype) and is **not an official DeepSeek product**; additions in this repository are MIT as well — the upstream license and copyright notice are in [NOTICE](NOTICE), the repository license in [LICENSE](LICENSE).

**Install.** From GitHub (available now): in *Plugins → Add plugin* use `github:jeffwu-1999/dsh-superagent`, or run `dsh plugin --profile web add "github:jeffwu-1999/dsh-superagent"`; the equivalent `git+https://github.com/jeffwu-1999/dsh-superagent.git` spec works too, and the lockfile records the resolved commit. `main` ships the built `lib/` directory. This fork's npm package name is `dsh-superagent-local` (it does not replace ReSerendipity's `@reserendipity/dsh-superagent`); after its first npm publication, install it with `dsh plugin --profile web add dsh-superagent-local` — before then that command returns 404. pnpm 11's default one-day `minimumReleaseAge` can defer a fresh version; name the version explicitly (`dsh-superagent-local@<version>`) to install it immediately.

**Nothing to do after installing:** `stateDir` is optional. Unconfigured, the plugin derives its own directory per profile — `<DSH home>/state/<profile>-superagent` (a profile named `superagent` keeps the historical `state/superagent`) — so one backend per state directory (the `<stateDir>.lock` rule) still holds and a fresh install just works. A fresh install is local by default: the inbox Source is mounted, its local actor is on the default admission list, and delivery is a local commit on the ticket branch. Override `stateDir` in `%USERPROFILE%\.dsh\profiles\<profile>\cordis.patch.yml` to choose a different directory (a custom path, migrated data, or a second instance); an explicit `stateDir` always wins, so existing deployments never move. A copyable example is in [`examples/profile.cordis.patch.yml`](examples/profile.cordis.patch.yml), which ships in the package.

**Optional — pin a build.** For a team-wide version, reproducing an issue or CI, append `#<full 40-character commit>` to the URL (`...git#<commit>`); the cost is that upgrading means editing the sha, otherwise the install stays on that old build. The repo ships built artifacts in `lib/`, so no build step is needed at install time. Requirements: Node `^22.19.0 || >=24`, DeepSeek Harness `>=0.2.1-alpha.2 <0.3.0`; one backend per state directory (lock-protected).

**Honest limits.** Windows 10/11 is fully validated (Tier 1); the three-platform CI matrix is green, with Linux recorded as Tier 2 (not yet verified end to end) and macOS kept at Tier 3 (CI covers only the Node test layer, with no real-machine verification). The plugin's POSIX branches are exercised by that CI, but end-to-end runs on POSIX are still unverified. The bundle sets no platform gate, so all three platforms install, with Windows the tested one. Executors run with full OS access by design (an operator-trust model, not a sandbox); the upstream baseline starts at v0.1.0 and is published on npm as `@reserendipity/dsh-superagent`; this local-first fork is maintained by jeffwu-1999 and its `dsh-superagent-local` package awaits first npm publication. The authoritative support-level and difference ledger is [docs/028-platform-support.md](docs/028-platform-support.md); differences from upstream are enumerated in [docs/WINDOWS-DELTA.md](docs/WINDOWS-DELTA.md).

**First use.** Nothing has to be configured: a fresh install runs local, with the inbox Source mounted and its local actor admitted by default. Drop a `.md` file into `<stateDir>/inbox/` (or use the panel's dispatch button) and its result lands in a reply file under `done/`; delivery is a commit on the ticket branch, merged by a person ([`docs/026`](docs/026-local-delivery.md)). GitHub delivery and its account/CLI/repository setup were removed; a legacy `mode` key is accepted and ignored. Optionally turn on Settings → Chief of staff: new main chats keep only dispatch/read tools, the tasks of one chat share a dedicated workspace, and an ended task returns the worker's complete result verbatim. The `dsh-superagent 执行器` / `dsh-superagent 主 Session` entries in the mode picker are presets for the plugin's two session roles — pick **Standard** for ordinary chats; preset rows have no hide setting, and both presets are functionally required.

## 文档索引

| 文档 | 内容 |
|---|---|
| [`SETUP.md`](docs/SETUP.md) | 给 Agent 读的安装向导（一次一个问题，最后统一执行） |
| [`WINDOWS-SETUP.md`](docs/WINDOWS-SETUP.md) | Windows 上的完整部署与排错 |
| [`WINDOWS-DELTA.md`](docs/WINDOWS-DELTA.md) | 与上游的逐项差异、上游跟随方法 |
| [`CHANGELOG.md`](CHANGELOG.md) | 本仓的版本历史 |
| [`NOTICE`](NOTICE) | 归属与新增部分声明 |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | 本仓内部结构：组件与依赖方向、数据流、外部依赖、边界与非目标、变更影响面 |
| [`docs/000`](docs/000-philosophy.md) | 设计哲学：尽可能少占用人的注意力 |
| [`docs/001`](docs/001-domain.md) | 领域模型：Trigger / Thread / Ticket / Assignment |
| [`docs/002`](docs/002-authorization.md) | 授权：谁能唤起 Agent、准入与两级过滤 |
| [`docs/003`](docs/003-execution.md) | 执行：执行器、会话、报告 |
| [`docs/004`](docs/004-prompts.md) | 提示词：段落组织与团队提示词 |
| [`docs/005`](docs/005-panel.md) | 面板：路由与视图 |
| [`docs/006`](docs/006-deployment.md) | 部署：profile、状态目录、契约 |
| [`docs/007`](docs/007-architecture.md) | 架构：模块与测试清单 |
| [`docs/008`](docs/008-cookbook.md) | 操作手册：常见任务的做法 |
| [`docs/009`](docs/009-declarative-settings.md) | 声明式设置文件 |
| [`docs/010`](docs/010-multi-source.md) | 多来源调研（未采纳的路线与原因） |
| [`docs/011`](docs/011-official-design-conformance.md) | 与官方设计的一致性审查 |
| [`docs/012`](docs/012-watchdog.md) | Watchdog 控制回路 |
| [`docs/013`](docs/013-full-duplex.md) | 全双工交互（§4.1）对照 |
| [`docs/014`](docs/014-chain-of-recall.md) | 链式召回（§3.3）对照 |
| [`docs/015`](docs/015-multi-instance.md) | 多实例：一边界一实例 |
| [`docs/017`](docs/017-independent-layer.md) | 独立实现层：补上游未做的机制 |
| [`docs/019`](docs/019-video-script.md) | 发布视频脚本（分镜 + 旁白） |
| [`docs/020`](docs/020-release-checklist.md) | 发布检查清单：发布前逐项验证与回滚 |
| [`docs/026`](docs/026-local-delivery.md) | 默认本地交付：内置本地工作区、开箱即用默认值、影响面与回滚 |
| [`docs/027`](docs/027-chat-router.md) | 主对话总管模式：工具剥夺、强制派发、独立会话与上下文隔离（可选功能，默认关闭） |
| [`docs/028`](docs/028-platform-support.md) | 平台支持矩阵与差异台账（支持等级、平台差异、证据索引；唯一权威） |
| [`docs/029`](docs/029-manual-verification.md) | POSIX 服务启动器真机验证清单（待执行，不是验证结果） |

## 常见问题

**它会自己改我的文件吗？** 只在你或名单里的人请求、或写下的规则允许时行动；每个工单有自己的执行目录，交付是工单分支上的一次本地提交，不推远端。同一总管对话派出的任务共享该对话的专属工作区。

**需要 GitHub 账号吗？** 不需要。默认本地模式，本地收件目录与内置本地工作区开箱即用；GitHub 交付模式及其账号、CLI、仓库配置已移除。

**需要常开一台机器吗？** 是。它是常驻进程；进程停了就不工作。外部可以挂一个定时检查（见 [`WINDOWS-SETUP.md`](docs/WINDOWS-SETUP.md)）
作为最外层兜底。

**数据存在哪里？** 每个实例一个状态目录：不配置时按 profile 派生 `<DSH home>/state/<profile>-superagent`（`superagent` profile 沿用 `state/superagent`），也可在 profile 的 `cordis.patch.yml` 显式指定 `stateDir` 覆盖：数据库、锁、工单目录、命令 shim 与 worker git 配置都在其中。
卸载插件不会删它。

**仓库里有没有绑定开发机的地方？** 没有。所有路径运行时推导，文档只用 `<install>`、`%LOCALAPPDATA%`、`<checkout>`
这类占位符；`tests/portability.spec.ts` 会扫描仓库内的文本文件（含 `lib/` 构建产物、`.css` 与无扩展名文件），
用户名与 home 目录在运行时从 `os.userInfo()` / `os.homedir()` 推导，检查本机 home、仓库绝对路径及各盘符下当前账号的 Windows 用户目录。普通文字或命令中的裸用户名不属于路径检查；账号依赖、动态拼接及其他目录布局仍需代码评审和行为测试。

**安装时报 `UNABLE_TO_VERIFY_LEAF_SIGNATURE`？** 这台机器或网络边界有 TLS 中间盒（公司代理、杀毒软件的 HTTPS 扫描），git 不认它的根证书。这与插件无关，克隆任何 GitHub 仓库都一样。把代理根证书导入系统信任区，或 `git config --global http.sslCAInfo <ca-bundle.pem>` 指向它的 CA 包；Node 侧需要时设 `NODE_EXTRA_CA_CERTS`。不要用 `http.sslVerify false` 绕过。详见 [`WINDOWS-DELTA.md`](docs/WINDOWS-DELTA.md) §8.5。

**为什么显示名和包名不一样？** 显示名是 DSH-Superagent；npm 包名是 `dsh-superagent-local`（独立无 scope 包名，不占用上游客的 `@reserendipity/dsh-superagent`）。包名是安装契约（插件 id、profile 依赖、内部路径），改动会破坏已安装实例；显示名只是给人看的。

## 目录结构

```
src/             插件本体（TypeScript）：来源、核心、执行器、面板服务
locale/          面板与插件页的显示名、描述（中英）
prompts/         提示词段落
docs/            编号设计文档（当前保留 000–015、017、019、020、026–029）与 Windows 操作说明
scripts/         启动/停止/状态脚本
tests/           单元与面板测试（文档与代码一致性也在其中）
```

## 开发与发布

- 开发与提交约定见 [CONTRIBUTING.md](CONTRIBUTING.md)；本地跑 `pnpm typecheck` 与 `pnpm vitest run`。
- 发布前跑 `pnpm release:check`（逐项 PASS/FAIL，失败退出码非 0）；在线两项核对 `releases/tags/v<版本>` 的资产与本地打出的 `.tgz` digest——改过打包内容（`package.json`、`files`）之后对已发布版本必然不一致，这是预期的「不要用旧资产冒充新构建」，新版本要等新 tag 与新资产。细则见 [`docs/020`](docs/020-release-checklist.md)，视频脚本见 [`docs/019`](docs/019-video-script.md)。
- 变更历史见 [CHANGELOG](CHANGELOG.md)。

## 致谢与归属

- **设计思想来源**：官方文章《Super-agent 设计探索：迈向更自主的 Agent 系统》。
- 上游与第三方来源的许可与版权声明统一写在 [`NOTICE`](NOTICE)；本仓许可见 [`LICENSE`](LICENSE)。
- `NOTICE` 与 `examples/` 都在发布包的 `files` 白名单里，所以安装副本内 `README` 指向 `NOTICE` 的相对链接同样有效。

## 许可

MIT，见 [`LICENSE`](LICENSE)。
