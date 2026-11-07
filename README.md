# DSH-Superagent

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Upstream](https://img.shields.io/badge/upstream-dsh--superagent--prototype-0969da)](https://github.com/deepseek-ai/dsh-superagent-prototype)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11-lightgrey)](#安装)
[![Node](https://img.shields.io/badge/node-%5E22.19.0%20%7C%7C%20%3E%3D24-3fb950)](#安装)

> **DSH-Superagent 是 DeepSeek Harness 的一个插件**：把 GitHub 仓库（issue / PR / 评论 / CI）、本地收件目录或飞书群聊里的事件，变成一条条可执行的工单——每条工单在上下文隔离的 DSH 会话里完成，再把结果回贴到原处。
>
> **非官方产品**：上游代码与设计由 DeepSeek Harness Team 以 MIT 授权，本仓新增部分同样以 MIT 发布；归属与分工见 [NOTICE](NOTICE)。

## 安装

**在 DeepSeek Harness 应用里**：插件 → 添加插件，粘贴本仓库地址与完整 40 位 commit。等价的命令行：

```powershell
dsh plugin --profile superagent add "git+https://github.com/ReSerendipity/dsh-superagent.git#<完整 commit>"
```

仓库自带 `lib/` 构建产物，安装时不需要再构建。要求 Node `^22.19.0 || >=24`、DeepSeek Harness `>=0.2.1-alpha.2 <0.3.0`；一个 `stateDir` 只允许一个后端（锁保护）。

tarball、本地目录、独立 profile 与常驻服务见 [WINDOWS-SETUP.md](docs/WINDOWS-SETUP.md)。当前没有已发布的 Release；离线发布闸门 `pnpm release:check -SkipOnline` 可随时跑。

![管理面板「概览」页：运行判读为「正常（对应 CLI 退出码 0）」，含派一张工单表单、待处理工单与执行器统计](docs/assets/readme-overview-local-20261107.png)

> **图**：管理面板「概览」页，本机真实运行截图（2026-11-07，`f426ec5` 构建，全新实例、`mode: local`、工单历史为空）。
> **Figure**: the management panel's Overview tab, a real local run (2026-11-07, build `f426ec5`, a fresh instance in `mode: local` with an empty ticket history).

![「来源」页：GitHub 已关闭，本地收件目录「运行中」](docs/assets/readme-sources-local-20261107.png)

> **图**：「来源」页——同一实例的 `mode: local` 初始状态：GitHub 源已关闭，本地收件目录「运行中」。
> **Figure**: the Sources tab — the same `mode: local` instance at first run: the GitHub source is off and the local inbox directory is running.

## 它是什么

单个 Coding Agent 已经能干活，但工作单位仍是「一次会话」：并行推进多项工作时，人得手动切换、记住上下文。DSH-Superagent 把这类工作变成**可排队、可观察、可回贴的工单**：一个仓库或一个收件目录连续产出事件，程序层准入与语义层评估决定哪些变成工单，每条工单在独立目录、上下文隔离的 DSH 会话里执行，完成后回贴评论或开 Pull Request。

它遵循官方文章里的设计：Router 只分派不干活、Worker 隔离执行、程序与模型两级过滤、订阅直通、链式召回、外部控制回路。上游已实现的机制直接复用（例如异步子任务用 Harness 自带的 `subagent`）；与上游的逐项差异和跟随方法见 [WINDOWS-DELTA.md](docs/WINDOWS-DELTA.md)。

## 它能做什么

| 能力 | 说明 |
|---|---|
| **事件源** | GitHub 的 issue / PR / 评论 / CI 结果；本地收件目录（丢 `.md` 即工单，无需 GitHub 账号）；可选飞书群聊 |
| **判断** | 程序层准入（谁能触发、什么算请求）+ 语义层评估（含糊的消息交给模型，必要时来问你） |
| **执行** | 每个工单一个**上下文隔离**的 DSH 会话，在独立目录里干活；完成后回贴评论或开 Pull Request |
| **运营** | 面板实时看触发/评估/执行/健康；一行运行判读对应 CLI 退出码；Watchdog 与 Router 分片按需开启 |
| **边界** | 插件运行期不依赖 WSL/tmux/Python；执行器按设计有完整 OS 权限——这是操作者信任模型，不是沙箱 |

## 第一次使用

1. **接上事件源**：设置 → 来源，填仓库与 GitHub CLI（或指定本地收件目录），确认状态变成「就绪」
2. **决定谁能触发**：设置 → 评估，把团队成员加入允许名单（名单外的人不会唤起它）
3. **确认判断策略**：明确请求直接接单；含糊的消息走语义评估，必要时来问你
4. **看执行与结果**：执行页看待处理工单，原 Thread 看回贴结果；需要介入时停止/继续

面板第一个标签是**介绍**；第一次打开概览还会给一张三步卡（接来源 → 派一张单 → 看回信）。Watchdog 间隔与 Router 分片在 设置 → 执行 里，默认按需开启，设计与取舍见 [`docs/012`](docs/012-watchdog.md)、[`docs/017`](docs/017-independent-layer.md)。

## 多实例

一个后端只服务一个 `stateDir`（锁保护）。需要多个上下文边界时开多个 profile / 多个 `stateDir`，各自独立重启。详见 [`docs/015`](docs/015-multi-instance.md)。

## English

**DSH-Superagent is a plugin for DeepSeek Harness.** It turns GitHub events (issues, pull requests, comments, CI results), a local inbox directory, or an optional Feishu group chat into tickets; each ticket runs in a context-isolated DSH session inside its own working directory and posts its result back.

It is built on the MIT-licensed [deepseek-ai/dsh-superagent-prototype](https://github.com/deepseek-ai/dsh-superagent-prototype) by the DeepSeek Harness Team and is **not an official DeepSeek product**; additions in this repository are MIT as well — see [LICENSE](LICENSE) and [NOTICE](NOTICE).

**Install.** *Plugins → Add plugin* in the app, paste this repository's GitHub URL with a full 40-character commit, or run `dsh plugin --profile <name> add "git+https://github.com/ReSerendipity/dsh-superagent.git#<commit>"`. The repo ships built artifacts in `lib/`, so no build step is needed at install time. Requirements: Node `^22.19.0 || >=24`, DeepSeek Harness `>=0.2.1-alpha.2 <0.3.0`; one backend per state directory (lock-protected).

**Honest limits.** Windows only, no macOS/Linux support; executors run with full OS access by design (an operator-trust model, not a sandbox); no published Release yet; the project is maintained by one person. Differences from upstream are enumerated in [docs/WINDOWS-DELTA.md](docs/WINDOWS-DELTA.md).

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
| [`docs/016`](docs/016-multi-instance-app.md) | 桌面外壳多实例（外壳已移除，仅历史记录） |
| [`docs/017`](docs/017-independent-layer.md) | 独立实现层：补上游未做的机制 |
| [`docs/018`](docs/018-delivery-state.md) | 交付状态与验收清单 |
| [`docs/019`](docs/019-video-script.md) | 发布视频脚本（分镜 + 旁白） |
| [`docs/020`](docs/020-release-checklist.md) | 发布检查清单：发布前逐项验证与回滚 |
| [`docs/021`](docs/021-feature-evidence.md) | 功能 ↔ 代码 ↔ 测试 ↔ 实测证据对照（发布前的自我审查） |
| [`docs/022`](docs/022-acceptance-criteria.md) | 阶段验收细则：前置断言 → 操作 → 后置判据，收口时逐条给证据 |
| [`docs/023`](docs/023-competitive-matrix.md) | 同类项目功能矩阵（2026-11-06 源码级实测）与差异化结论 |
| [`docs/024`](docs/024-community-sources.md) | 社区 Source 的接缝现状（含一次失败尝试）与面板/CLI 诊断分工 |
| [`docs/025`](docs/025-panel-ux-review.md) | 面板可用性审查（7 页实机）与第一轮改造：内部预设命名、面板内派单 |
| [`docs/026`](docs/026-local-delivery.md) | `mode: local` 交付形态：选入路径（内置本地工作区）与默认值决策备忘、影响面与回滚 |
| [`docs/027`](docs/027-windows-port-notes.md) | Windows 移植期机器可读笔记：服务管理器的进程/管道事实、`.cmd` 语义、残留风险（历史记录） |

## 常见问题

**它会自己改我的仓库吗？** 只在你或名单里的人请求、或团队写下的规则允许时行动；它写出的内容都在它自己的账号名下，
并出现在原 Thread 里。自动合并默认关闭。

**必须有自己的 GitHub 账号吗？** 分两条路线，见 [`WINDOWS-SETUP.md`](docs/WINDOWS-SETUP.md) §6.0。走 **Mode B**（GitHub 派单、团队语义）需要专用智能体账号——它做的事都记在那个账号名下，不要用你自己的主账号。走 **Mode A**（本地收件目录派单）不需要第二个账号：丢文件即请求，结果写回信文件。两条路线都遵守「派单账号 ≠ 执行账号」。

**需要常开一台机器吗？** 是。它是常驻进程；进程停了就不工作。外部可以挂一个定时检查（见 [`WINDOWS-SETUP.md`](docs/WINDOWS-SETUP.md)）
作为最外层兜底。

**数据存在哪里？** 每个实例一个状态目录（默认 `~/.dsh/state/superagent`）：数据库、锁、工单目录、凭据目录。
卸载插件不会删它。

**仓库里有没有绑定开发机的地方？** 没有。所有路径运行时推导，文档只用 `<install>`、`%LOCALAPPDATA%`、`<checkout>`
这类占位符；`tests/portability.spec.ts` 会扫描全仓，出现开发机的绝对路径或用户名就让测试失败。

**为什么显示名和包名不一样？** 包名是安装契约（插件 id、profile 依赖、内部路径），改了会破坏已安装实例；
显示名只是给人看的。

## 目录结构

```
src/             插件本体（TypeScript）：来源、核心、执行器、面板服务
locale/          面板与插件页的显示名、描述（中英）
prompts/         提示词段落
docs/            编号设计文档（000–027）与 Windows 操作说明
scripts/         启动/停止/状态脚本
tests/           单元与面板测试（文档与代码一致性也在其中）
```

## 开发与发布

- 开发与提交约定见 [CONTRIBUTING.md](CONTRIBUTING.md)；本地跑 `pnpm typecheck` 与 `pnpm vitest run`。
- 发布前跑 `pnpm release:check`（逐项 PASS/FAIL，失败退出码非 0）；细则见 [`docs/020`](docs/020-release-checklist.md)，视频脚本见 [`docs/019`](docs/019-video-script.md)。
- 变更历史见 [CHANGELOG](CHANGELOG.md)。

## 致谢与归属

- **上游项目与设计**：[deepseek-ai/dsh-superagent-prototype](https://github.com/deepseek-ai/dsh-superagent-prototype)，
  MIT，Copyright (c) 2026 DeepSeek Harness Team。上游也明确说明：它是研究原型，不是官方产品。
- **设计思想来源**：官方文章《Super-agent 设计探索：迈向更自主的 Agent 系统》。
- **本仓新增部分**：Windows 平台层、管理面板与交付纪律、Watchdog 深化、Router 分片、文档与测试，以 MIT 发布，详见 [`NOTICE`](NOTICE)。
- **社区参考**：[hxh230802/dsh-superagent-prototype](https://github.com/hxh230802/dsh-superagent-prototype)
  （MSP 本机感知与经验库方向），其 MIT 许可与原创性归其作者。
- **早期内容**：`docs/011`–`docs/018` 的部分内容最初由 [Check-mj 的 Windows 移植](https://github.com/Check-mj/dsh-superagent-windows) 编写（同为 MIT），三处来源的分工在 [`NOTICE`](NOTICE) 里写明。

## 许可

MIT，见 [`LICENSE`](LICENSE)。
