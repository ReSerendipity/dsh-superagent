# DSH-Superagent

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Upstream](https://img.shields.io/badge/upstream-dsh--superagent--prototype-0969da)](https://github.com/deepseek-ai/dsh-superagent-prototype)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11-lightgrey)](#安装当前路线)
[![Node](https://img.shields.io/badge/node-%5E22.19.0%20%7C%7C%20%3E%3D24-3fb950)](#安装当前路线)

> **这是 DeepSeek 团队最新的 SuperAgent 在 DSH 工具里的 Windows 深度适配版（非官方产品，版权归原作者）。**
> Upstream: [deepseek-ai/dsh-superagent-prototype](https://github.com/deepseek-ai/dsh-superagent-prototype) · MIT · Copyright (c) 2026 DeepSeek Harness Team
>
> 本仓库基于上面这个官方原型做适配，目标是让它成为**在 Windows 上可日常使用的深度适配版**：作为插件寄住官方
> DeepSeek Harness 应用（或独立 profile）、Windows 平台层、管理面板与交付纪律，并补齐官方文章里描述、上游尚未实现的部分
> （Watchdog 控制回路、Router 分片）。早期的便携 Electron 外壳是**历史路线**，见文末「历史路线」一节。
> 上游代码与设计版权归 DeepSeek Harness Team；本仓库新增部分同样以 MIT 发布。与上游的差异逐条记录在
> [WINDOWS-DELTA.md](docs/WINDOWS-DELTA.md)，上游更新可合并。
>
> **本仓库独立维护。** 2026-11-06 重建过历史，当前是一条独立历史（0.3.0 为起点），不再沿用任何前身的提交史；与上游的差异以 [WINDOWS-DELTA.md](docs/WINDOWS-DELTA.md) 的逐条清单为准，上游更新按该文件 §5 的方式移植。
> `windows-app/` 与 docs/011–docs/018 的部分内容最初由 [Check-mj 的 Windows 移植](https://github.com/Check-mj/dsh-superagent-windows) 编写（同为 MIT），三处来源的分工在 [NOTICE](NOTICE) 里写明。
>
> **This repository is the Windows adaptation of the official project above, not an official DeepSeek product.**
> The upstream code and design are MIT-licensed by the DeepSeek Harness Team; the additions here are MIT as well.

> **显示名是 DSH-Superagent；npm 包名仍是 `dsh-superagent`**（插件 id、profile 依赖名与内部路径不变，
> 改名会破坏已安装实例）。

> **上游的定位没有变**：官方原型是研究代码、不是官方产品。本适配版继承这一说明，并把它做成可日常使用的一层。

![管理面板「概览」页：运行判读为「正常（对应 CLI 退出码 0）」，含派一张工单表单、待处理工单与执行器统计](docs/assets/readme-overview-20261107.png)

> **图**：管理面板「概览」页，本机真实运行截图（2026-11-07，`0426b6e` 构建，独立实例、工单历史为空的初始状态）。
> **Figure**: the management panel's Overview tab, a real local run (2026-11-07, build `0426b6e`, a fresh instance with an empty ticket history).

![「来源」页：GitHub 与本地收件目录两个来源均为「运行中」](docs/assets/readme-sources-20261107.png)

> **图**：「来源」页——GitHub 仓库与本地收件目录两个事件源都处于「运行中」。
> **Figure**: the Sources tab — both event sources (GitHub repository and the local inbox directory) report "running".

DSH-Superagent 把 DeepSeek 团队最新的 SuperAgent 形态搬进 DSH 工具，并做了 Windows 深度适配。它不是一个只盯一个仓库的脚本，
而是把这种形态做成**能日常使用的软件**，覆盖一条完整链路和它周围的人：

| 它做什么 | 具体能力 |
|---|---|
| **事件源** | GitHub 仓库的 issue / PR / 评论 / CI 结果；可选接入飞书群聊；所有来源都能同时观察，面板里逐条可见 |
| **判断** | 程序层准入（谁能触发、什么算请求）+ 语义层评估（含糊的消息交给模型判断，必要时来问你） |
| **执行** | 每个工单一个**上下文隔离**的 DSH 会话，在独立目录里干活；完成后回贴评论或开 Pull Request |
| **运营** | 面板看触发/评估/执行/健康；一行运行判读对应 CLI 退出码；Watchdog 定时判断进展；Router 分片按 Thread 分配 |
| **落地** | 作为插件装进官方 DeepSeek Harness 应用（或独立 profile），不需要第二个程序；插件运行期不依赖 WSL/tmux/Python。命令行的服务管理器 `scripts/dsh-superagent` 是上游那个 Python 文件的 Windows 分支，需要 Python ≥3.8（`tmux` 不需要，已换成分离进程 + pidfile + 命名管道，见 [`WINDOWS-SETUP.md`](docs/WINDOWS-SETUP.md) §2.5–§2.6）；产物自包含依赖，git / tarball / 本地目录三条安装路都能跑 |

它遵循的设计来自官方文章：Router 只分派不干活、Worker 隔离执行、程序与模型两级过滤、订阅直通、链式召回、
外部控制回路。**上游没实现的部分由本适配版补上**（Watchdog 深化、Router 分片），**上游已实现的部分绝不重复造**
（例如异步子任务直接用 DeepSeek Harness 自带的 `subagent`）。

## English

**DSH-Superagent is a Windows-focused adaptation of DeepSeek's official SuperAgent prototype for the DSH tool** ([deepseek-ai/dsh-superagent-prototype](https://github.com/deepseek-ai/dsh-superagent-prototype), MIT, © DeepSeek Harness Team). It is not an official DeepSeek product; the upstream engine (`src/core/**`) is kept byte-identical and all adaptation lives in the platform layer, the management panel, docs and tests.

**What it does.** It turns a GitHub repository (issues, pull requests, comments, CI results) — plus an optional local inbox directory or Feishu group chat — into a continuous stream of event sources. Program-level admission plus model-level assessment decide which messages become tickets; each ticket runs in a **context-isolated** DSH session inside its own working directory and posts its result back (a comment or a pull request). A web panel shows triggers, assessments, executors and health in real time; a one-line runtime verdict maps to CLI exit codes.

**What this adaptation adds on Windows.** The plugin runs inside the official DeepSeek Harness desktop app or a standalone profile, with no WSL/tmux/Python dependency at runtime; a service-manager branch of the upstream Python script manages CLI profiles; a declarative JSON settings file (with a generated [JSON Schema](schema/declarative-settings.schema.json)) makes configuration diffable and reviewable; deepened Watchdog control loop and Router thread sharding close the two gaps the upstream prototype leaves open; and the repository carries a strict verification discipline — every feature is tied to acceptance criteria with local test and live-app evidence ([docs/022-acceptance-criteria.md](docs/022-acceptance-criteria.md)).

**Install.** Inside the DeepSeek Harness app: *Plugins → Add plugin*, then paste this repository's GitHub URL with a full 40-character commit. From the command line: `dsh plugin --profile <name> add "git+https://github.com/ReSerendipity/dsh-superagent.git#<commit>"` — the repo ships built artifacts in `lib/`, so no build step is needed at install time. Requirements: Node `^22.19.0 || >=24`, DeepSeek Harness `>=0.2.1-alpha.2 <0.3.0`; one backend per state directory (lock-protected).

**Honest limits.** Executors run with full OS access by design (the main session is read-only) — this is an operator-trust model, not a sandbox; Windows only, no macOS/Linux support; no public releases or tags yet beyond `v0.3.0`; the project is maintained by one person.

**License and attribution.** Upstream code and design are MIT-licensed by the DeepSeek Harness Team; additions in this repository are MIT as well — see [LICENSE](LICENSE) and [NOTICE](NOTICE). Differences from upstream are enumerated in [docs/WINDOWS-DELTA.md](docs/WINDOWS-DELTA.md) and upstream updates are merged from there.

## 安装（当前路线）

**推荐：装进官方 DeepSeek Harness 应用。** 应用里 插件 → 添加插件，框里接受三种输入：npm 包名、GitHub 仓库地址
（带完整 commit）、**本地目录路径**。本地目录会被记成 `link:`；自 0.4.0 起产物自带依赖，所以这条路也能直接跑
（此前 `link:` 不装依赖会起不来，见 `docs/021` §2.11–§2.12）。装完重启应用，侧栏出现 DSH-Superagent。
注意：这个框**不接受 `.tgz` 文件路径**——tarball 走下面的命令行路线。

**命令行 / 独立 profile：**

```powershell
# 1) tarball：一条命令，不依赖 git 与构建
pnpm pack:plugin                     # 产出 dist\dsh-superagent-<version>.tgz 与 .sha256
dsh plugin --profile superagent add "file:<绝对路径>\dist\dsh-superagent-<version>.tgz"

# 2) git：仓库已包含构建产物（lib/），安装时无需再构建
dsh plugin --profile superagent add "git+https://github.com/ReSerendipity/dsh-superagent.git#<完整 commit>"

# 3) 本机 checkout：想直接改代码时用
dsh plugin --profile superagent add "link:<checkout>"
```

运行要求：Node `^22.19.0 || >=24`、DSH `>=0.2.1-alpha.2 <0.3.0`（0.2.1 与 0.2.2 的运行时都实测过，见 `docs/021` §2.8）。
一个 `stateDir` 只允许一个后端（锁保护）。

**目前没有已发布的 Release**：仓库仍 private，`release:check` 的两项在线检查要等转公开并发 Release 才会绿。
历史外壳的 `install.ps1` 一行命令现在没有可下载的 Release 资产，跑了会失败，见文末「历史路线」。

面板第一个标签是**介绍**；第一次打开概览还会给一张三步卡（接来源 → 派一张单 → 看回信）。

## 它解决什么问题

单个 Coding Agent 已经能干活，但它的工作单位仍是「一次会话」：并行推进多项工作时，人得手动切换并记住上下文。
官方文章把这种形态称为 Super-agent，并给出四个特征——**连续、高效、主动、持久**。本适配版把这套形态搬到
Windows 上，让它能像普通软件一样安装、启动、常驻，并把设计里的可调项做进设置面板。

## 能力

| 能力 | 说明 |
|---|---|
| **寄住官方应用** | 作为插件装进 DeepSeek Harness，不需要第二个程序、不需要 tmux/Python/WSL；也可用独立 profile |
| **三个事件源** | GitHub（issue/PR/评论/CI）、本地收件目录（丢 `.md` 即工单，可无 GitHub 账号）、可选飞书 |
| **主动式工作流** | 轮询 → 程序层过滤 → 语义层评估 → 建单执行 → 结果回贴；触发、评估、工单、回贴全在面板可见 |
| **授权边界** | 每来源自己的允许名单 + 准入表；面板用人话三组表单编辑（谁可以派活 / 哪些自动接 / 哪些只记录） |
| **可观测** | 一行运行判读对应 CLI 退出码；失败原因、健康项、工单会话与报告、轮询状态都在面板里 |
| **可配置** | 面板设置 + 声明式配置文件（[`docs/009`](docs/009-declarative-settings.md)）；提示词有风格预设与版本历史；新增行为全部 opt-in |
| **交付可信** | 回信文件由投递凭据投影重建，`scripts/a9-check.js` 可对账；提交带署名与共同作者 trailer |
| **可跟随上游** | 每项差异记在 [`WINDOWS-DELTA.md`](docs/WINDOWS-DELTA.md)；上游实现同名机制时删掉我们的版本切回上游 |

## 与上游的差异（摘要）

完整清单与合并方法见 [`WINDOWS-DELTA.md`](docs/WINDOWS-DELTA.md)。

- **Windows 平台层**：batch 垫片、`cmd.exe /d /s /c`、服务钩子、watchdog 四态 + guard 循环；不依赖 WSL/tmux/Python
- **寄住与安装**：插件进官方应用 / 独立 profile；产物自包含依赖；tarball + sha256 一条命令
- **面板**：介绍页、一行运行判读、面板内派单、人话策略编辑器、提示词风格预设、首跑三步卡、标题旁术语表
- **交付纪律**：回信由投递凭据重建（A-9 根治）、署名与共同作者 trailer、local 模式不声称有 PR
- **Watchdog 深化**（文章 §6）：跨 tick 差分（健康时不唤醒）、停滞识别（看起来在跑其实不动）、常驻指令
- **Router 分片**（文章 §2.1）：按 Thread 稳定分配、分片会话按需创建、健康可见；默认关闭
- **历史外壳**（`windows-app/`）：便携布局、内置工具链、安装器、诊断页、多实例——代码保留但**非当前推荐路线**，见文末「历史路线」

## 第一次使用

1. **接上仓库**：设置 → 来源，填仓库与 GitHub CLI，确认状态变成「就绪」
2. **决定谁能触发**：设置 → 评估，把团队成员加入允许名单（名单外的人不会唤起它）
3. **确认判断策略**：明确请求直接接单；含糊的消息走语义评估，必要时来问你
4. **看执行与结果**：执行页看待处理工单，原 Thread 看回贴结果；需要介入时停止/继续

更细的说明在面板「介绍」页与 [`SETUP.md`](docs/SETUP.md)（给 Agent 读的安装向导）。

## 多实例 / 多上下文边界

一个后端只服务一个 `stateDir`（锁保护）。多个上下文边界 = 多个 profile / 多个 `stateDir`，各自独立重启、独立 Watchdog。
详见 [`docs/015`](docs/015-multi-instance.md) 与 [`docs/016`](docs/016-multi-instance-app.md)。
`windows-app\instances.ps1` 的快捷方式流程属于历史外壳路线，见文末。

## 控制回路与分片

面板 **设置 → 执行 → 控制回路（Watchdog）与 Router 分片**：

| 设置 | 默认 | 作用 |
|---|---|---|
| `watchdogMinutes` | 30 | 摘要间隔；0 关闭。健康且无变化时不会唤醒模型 |
| `watchdogStallMinutes` | 45 | 工单多久没推进算「停滞」 |
| `watchdogGuidance` | 空 | 常驻指令，随每次摘要下发给 Watchdog |
| `routerShards` | 1 | Router 分片数，按 Thread 固定分配；**改后需重启** |

设计与取舍见 [`docs/012`](docs/012-watchdog.md)、[`docs/017`](docs/017-independent-layer.md)。

## 历史路线：便携外壳（windows-app/）

`windows-app/` 保留着一套便携 Electron 外壳：自带后端与 git/gh/PowerShell 7、安装器、诊断与错误页、`instances.ps1`
多实例。**它不是当前推荐路线**：日常路径已改为寄住官方应用（见「安装」）；本机上的外壳安装根与快捷方式已在
2026-11-06 清掉（`docs/021` §2.5），源码与构建脚本保留以便需要时重建，也仍有独立维护。

```powershell
# 仅在你明确要外壳时才用：先构建再装
node windows-app\build-portable.js
windows-app\install.cmd -Force
# 外壳的多实例快捷方式
windows-app\instances.ps1 -Action add -Name team-b -Label "Team B" -StateDir "C:\Users\<you>\.dsh\state\team-b"
```

`install.ps1` 的 `irm … | iex` 一行命令依赖**已发布的 Release 资产**；当前仓库 private、未发 Release，那条命令现在会失败。
外壳独有的三项能力（preflight 横幅、失败页重启、`--instance` 多实例）在当前机器上没有承载体；它们的旧实测记录在
`docs/022` §9，含义是"曾在 0.2.1 上跑通、产物已清理"，不是现在可复跑。

## 发布者

发布前跑一条命令：`pnpm release:check`（逐项 PASS/FAIL，失败退出码非 0）。细则见 [`docs/020`](docs/020-release-checklist.md)；视频脚本见 [`docs/019`](docs/019-video-script.md)。

## 目录结构

```
windows-app/     历史路线：便携 Electron 外壳、打包脚本、安装器、实例管理（非当前推荐，见「历史路线」）
src/             插件本体（TypeScript）：来源、核心、执行器、面板服务
locale/          面板与插件页的显示名、描述（中英）
prompts/         提示词段落
docs/            编号设计文档（000–019）与 Windows 操作说明
scripts/         启动/停止/状态脚本
tests/           单元与面板测试（文档与代码一致性也在其中）
```

## 文档索引

| 文档 | 内容 |
|---|---|
| [`SETUP.md`](docs/SETUP.md) | 给 Agent 读的安装向导（一次一个问题，最后统一执行） |
| [`WINDOWS-SETUP.md`](docs/WINDOWS-SETUP.md) | Windows 上的完整部署与排错 |
| [`WINDOWS-DELTA.md`](docs/WINDOWS-DELTA.md) | 与上游的逐项差异、上游跟随方法 |
| [`CHANGELOG.md`](CHANGELOG.md) | 本适配版的版本历史 |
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
| [`docs/016`](docs/016-multi-instance-app.md) | 应用内多实例管理与凭据种子 |
| [`docs/017`](docs/017-independent-layer.md) | 独立实现层：补上游未做的机制 |
| [`docs/018`](docs/018-delivery-state.md) | 交付状态与验收清单 |
| [`docs/019`](docs/019-video-script.md) | 发布视频脚本（分镜 + 旁白） |
| [`docs/020`](docs/020-release-checklist.md) | 发布检查清单：发布前逐项验证与回滚 |
| [`docs/021`](docs/021-feature-evidence.md) | 功能 ↔ 代码 ↔ 测试 ↔ 实测证据对照（发布前的自我审查） |
| [`docs/022`](docs/022-acceptance-criteria.md) | 阶段验收细则：前置断言 → 操作 → 后置判据，收口时逐条给证据 |
| [`docs/023`](docs/023-competitive-matrix.md) | 同类项目功能矩阵（2026-11-06 源码级实测）与差异化结论 |
| [`docs/024`](docs/024-community-sources.md) | 社区 Source 的接缝现状（含一次失败尝试）与面板/CLI 诊断分工 |
| [`docs/025`](docs/025-panel-ux-review.md) | 面板可用性审查（7 页实机）与第一轮改造：内部预设命名、面板内派单 |

## 常见问题

**它会自己改我的仓库吗？** 只在你或名单里的人请求、或团队写下的规则允许时行动；它写出的内容都在它自己的账号名下，
并出现在原 Thread 里。自动合并默认关闭。

**必须有自己的 GitHub 账号吗？** 分两条路线，见 [`WINDOWS-SETUP.md`](docs/WINDOWS-SETUP.md) §6.0。走 **Mode B**（GitHub 派单、团队语义）需要专用智能体账号——它做的事都记在那个账号名下，不要用你自己的主账号。走 **Mode A**（本地收件目录派单）不需要第二个账号：丢文件即请求，结果写回信文件。上游"派单账号 ≠ 执行账号"的铁律没有被修改，只是被旁路到了另一条 Source 上。

**需要常开一台机器吗？** 是。它是常驻进程；进程停了就不工作。外部可以挂一个定时检查（见 [`WINDOWS-SETUP.md`](docs/WINDOWS-SETUP.md)）
作为最外层兜底。

**数据存在哪里？** 每个实例一个状态目录（默认 `~/.dsh/state/superagent`）：数据库、锁、工单目录、凭据目录。
卸载应用不会删它。

**仓库里有没有绑定开发机的地方？** 没有。所有路径运行时推导，文档只用 `<install>`、`%LOCALAPPDATA%`、`<checkout>`
这类占位符；`tests/portability.spec.ts` 会扫描全仓，出现开发机的绝对路径或用户名就让测试失败。

**为什么显示名和包名不一样？** 包名是安装契约（插件 id、profile 依赖、内部路径），改了会破坏已安装实例；
显示名只是给人看的。

## 致谢与归属

- **上游项目与设计**：[deepseek-ai/dsh-superagent-prototype](https://github.com/deepseek-ai/dsh-superagent-prototype)，
  MIT，Copyright (c) 2026 DeepSeek Harness Team。上游也明确说明：它是研究原型，不是官方产品。
- **设计思想来源**：官方文章《Super-agent 设计探索：迈向更自主的 Agent 系统》。
- **本适配版**：Windows 平台层、寄住官方应用的面板与交付纪律、Watchdog 深化、Router 分片、文档与测试（另含历史便携外壳），以 MIT 发布，详见 [`NOTICE`](NOTICE)。
- **社区参考**：[hxh230802/dsh-superagent-prototype](https://github.com/hxh230802/dsh-superagent-prototype)
  （MSP 本机感知与经验库方向），其 MIT 许可与原创性归其作者。

## 许可

MIT，见 [`LICENSE`](LICENSE)。
