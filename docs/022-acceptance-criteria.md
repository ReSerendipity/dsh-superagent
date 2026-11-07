# 022 阶段验收细则（前置断言 → 操作 → 后置判据）

> **为什么有这份文件**：本项目此前只有阶段标签（Phase 2 纪律注入、Phase 3 值守闭环、Phase 4 本地收件目录、Phase 5 反向联动），**没有任何书面的完成判据**。首单验收实际执行的是 4 条磁盘断言，而它被引用为"Validation 1–9"——那份清单从未被写出来。缺判据的后果不是"不好检查"，是**每一轮都可以自称完成**。本文件把标准固定下来：今后任何阶段收口，按此逐条给证据，**空输出一律记未证**。
>
> 三条贯穿全部阶段的硬规则：
> 1. **磁盘事实 > 界面转述**。任何"面板显示已完成"都不算证据，只算线索；证据是文件、提交、命令输出与退出码。
> 2. **每条判据必须三件套**：实际命令 + 非空输出 + 内容匹配。缺一不成立。
> 3. **未覆盖的格子主动交代**。不允许把"没测"写成"通过"。

---

## 0. 通用收口闸（每个阶段结束都要过）

| # | 前置断言 | 操作 | 后置判据 |
|---|---|---|---|
| G1 | 工作树干净或有已知未提交项且已点名 | `pnpm typecheck && pnpm build` | 两者退出码 0，无输出截断 |
| G2 | 同上 | `pnpm vitest run` | `Tests 1196 passed \| 48 skipped` 或**更高**，且 FAIL 列表为空；数字下降必须解释 |
| G3 | 同上 | `pnpm release:check` | 退出码 0；任何一项红即本阶段不得收口 |
| G4 | 后端在跑 | `scripts\dsh-superagent.cmd status` | 退出码 **0**；`2`/`3` 属部件报错或待配置，**不是**重启能解决的，须单独定性 |
| G5 | 同上 | `GET /orchestrator/api/state`（带 `x-orchestrator-request: 1`） | `health` 全部部件 `state=ready`；逐个列出部件名与数量，**不写"全绿"** |
| G6 | 本阶段有代码改动 | `git log --oneline origin/main..HEAD` | 每个提交都有 `Signed-off-by`；未推送的提交数与声称数一致 |
| G7 | 本阶段声称做过实测 | 对每条实测声明复跑其命令 | 输出与本文件记录逐字一致；复跑不了的标注"历史证据，未复核" |

---

## 1. Phase 1 — 环境、治理准备与首单（收尾验收）

### 1.1 环境与模型链路

| # | 前置断言 | 操作 | 后置判据 |
|---|---|---|---|
| P1-1 | profile 目录存在 | 读 `profiles\superagent\cordis.patch.yml` 的 provider 段 | 与桌面 profile 的 provider 一致；`setup` 为 `null` |
| P1-2 | 后端已重启 | G5 的健康面 | `evals` 部件 `ready`（不是 `error`）；detail 里**不含** `unavailable` |

### 1.2 治理准备

| # | 前置断言 | 操作 | 后置判据 |
|---|---|---|---|
| P1-3 | 检出是浅克隆 | `git rev-list --count HEAD` | 数值等于完整历史长度（本机实测 93），不是 1 |
| P1-4 | 需要跟踪官方 | `git remote -v` | 存在 `upstream` = 官方原型仓，且 `upstream/main` 可解析 |
| P1-5 | 需要基线锚点 | `git tag -l upstream-base` + `git rev-parse upstream-base` | tag 存在且指向官方那一次提交 |

### 1.3 首单端到端（M1）

| # | 前置断言 | 操作 | 后置判据 |
|---|---|---|---|
| P1-6 | 监听仓是试验仓 | `GET /orchestrator/api/state` 读 `setup.accounts.repository` | 等于 demo 仓；**若等于任何生产仓，立即停止并上报** |
| P1-7 | 收件目录可用 | 投放只读任务 `.md` → 等待一个轮询周期 | 原文件从 `inbox\` **消失**并出现在 `inbox\done\`（移动即读取位点） |
| P1-8 | 工单成立 | 只读打开 `orchestrator.sqlite`（`?mode=ro`）查 `trigger`/`decision`/`ticket` | 该文件有 Trigger；最新 decision `kind=accept` 且 `strength=explicit`；`ticket` 表有对应行 |
| P1-9 | worker 已起 | 读 `done\<文件>.reply.md` | 存在 `**acknowledgement · <ISO> · <文件>**` 段，且逐条复述任务与判据（不是套话） |
| P1-10 | 干活目录建起来了 | `Get-ChildItem <stateDir>\work\` | 存在 `<工单短名>-<id前12位>\`，其内 `.git` 存在（文件或目录皆算） |
| P1-11 | **交付真实** | 对回信里每项声明，在工作树目录内跑对应 git 命令 | 分支名、`git log --oneline -1`、目录第一层 **三项各自 rc=0、输出非空、与回信逐字相等** |
| P1-12 | 零副作用（只读单） | `git status --porcelain`；`git branch -r` | 前者 0 行；后者只有 `origin/main`，无 `agent/*`、无提交、无 push |
| P1-13 | 失败也算证据 | 若曾失败 | 失败被如实写进回信且停在"需人拍板"，不是被重试掩盖 |

**M1 判定**：P1-6…P1-12 全部成立才算通过。P1-11 是唯一不可降级的一条——**回信自述与磁盘输出不符即整单作废**。

---

## 2. Phase 2 — 纪律注入

| # | 前置断言 | 操作 | 后置判据 |
|---|---|---|---|
| P2-1 | 面板提示词可读 | 读 Communication / Ticket scope / Delivery requirements 三节 | 每节都含带标记的纪律段落；敏感值打码、"空输出=未证"、可验证完成判据、目录边界、commit 身份+DCO **五项各自成段** |
| P2-2 | 版本化 | 读提示词 revision 历史 | 每次保存产生不可变版本；当前 revision 号与声称一致 |
| P2-3 | skill 注入 | 读回 orchestration-discipline 团队 skill | 内容读回与写入逐字节一致（不靠"保存成功"的返回码） |

## 3. Phase 3 — 值守闭环（可选，仅 CLI 无人值守路径）

| # | 前置断言 | 操作 | 后置判据 |
|---|---|---|---|
| P3-1 | 脚本存在且可解析 | 手动跑一个 tick | `watchdog.log` 新增一行；脚本自身退出码恒 0 |
| P3-2 | 四态处置正确 | 分别构造 exit 0/1/2/3 | 0→`RESOLVED`；1→`restart --respect-stop` 且失败计数 +1；**2/3 只告警、绝不重启** |
| P3-3 | 告警不刷屏 | 同一故障连跑多 tick | `alerts.log` 同一签名只出现一次 `ALERT`，恢复时成对 `RESOLVED` |
| P3-4 | 瞬态不虚计 | 非零重启后 | 宽限复探命中则不计失败；`last-state.json` 的 `failedRestarts` 恢复后归 0 |
| P3-5 | 三条死亡路径（仅 CLI 路径） | 分别触发 | 注销结束 / `disabled` 标记退出并自删 `loop.pid` / 人为 `stop` 不被复活（`Intentional stop is active`） |
| P3-6 | 单实例（仅 CLI 路径） | 循环在跑时二次启动 | 打印 `guard already running (pid …)`、退出 0、pid 文件未被覆盖 |

> P3-5 的"注销→登录后自动拉起"依赖操作员本人安装启动项，**自动化上下文无法代验**。本条属于 **CLI 无人值守路径的可选验收，不阻塞官方应用路径的交付**：应用内路径下宿主由应用自己启停，guard 与插件共用 `stateDir`/插件锁（应用持锁期间无法激活插件），且 guard 监督不到应用的后端。未安装期间记"未实测"，不得记"通过"。

## 4. Phase 4 — 本地收件目录 Source

| # | 前置断言 | 操作 | 后置判据 |
|---|---|---|---|
| P4-1 | 代码与契约 | `pnpm vitest run tests/inbox.spec.ts tests/bundle-patch.spec.ts` | inbox 12 例全绿；bundle 契约含 inbox 插入项 |
| P4-2 | 五处登记齐备 | 逐一读 `tsdown.config.ts`、`package.json` 导出、`cordis.patch.yml`、profile、`docs/007` 模块/测试表 | 五处都能 grep 到；缺一即未完成 |
| P4-3 | 幂等 | 同一未改动文件重复投放 | Trigger id 相同、不建新工单；改内容或 mtime 后 id 变、算新事件 |
| P4-4 | 归档即位点 | 重启后端 | `done\` 里的文件**不被重放**，不产生重复工单 |

## 5. Phase 5 — 反向联动

| # | 前置断言 | 操作 | 后置判据 |
|---|---|---|---|
| P5-1 | 编排技能能驱动本插件 | 读 `external-agent-orchestration` 的 `references/apps.md` | 存在 DSH-Superagent 条目，且写清派单通道、磁盘判据、健康面、额度与故障的区分 |
| P5-2 | 真源与副本一致 | 对 `Agent-Knowledge` 真源与各应用副本取 md5 | 全部一致（同步方向只允许仓库 → 副本） |
| P5-3 | 运维手册覆盖新特性 | grep 收件目录 / 值守 / guard | `docs/WINDOWS-SETUP.md` 三处均有实义段落，不是只有标题 |
| P5-4 | 证据账本同步 | 读 `docs/021` | 本阶段每份实测都有对应行，且行内引用的文件/命令可被复跑 |

---

## 6. Mode A 写链路验收（M2，2026-11-05 实跑）

| # | 前置断言 | 操作 | 后置判据 |
|---|---|---|---|
| P6-1 | prepare 走本地 worktree | `git -C <base clone> worktree list` | 出现 `<stateDir>\work\<工单短名>-<id前12位>`，分支 `agent/<工单短名>` |
| P6-2 | 只碰指定文件 | `git -C <worktree> diff --name-only main...HEAD` | 输出**恰好等于**工单限定的文件清单，多一个文件即不合格 |
| P6-3 | 提交身份钉死 | `git log -1 --format=%B` | 含 `Signed-off-by:`；作者邮箱是智能体账号的 noreply，不是操作员本人 |
| P6-4 | 分支已推送 | `git branch -r --list 'origin/agent/*'` | 该分支存在；同时 `origin/main` 提交数**不变**（未被直接推主） |
| P6-5 | PR 归属正确 | `gh pr view --json state,baseRefName,headRefName,author,autoMergeRequest` | `OPEN`、base=主分支、head=`agent/<工单短名>`、author 非空、`autoMergeRequest` 为 `null`（**Mode A 下必须为 null**，否则等于自己合自己的代码） |
| P6-6 | **证据进回信** | 读 `done\<文件>.reply.md` | 每一项判据的**命令与原始输出都写在这份回信里**；出现"详见内部报告/完整证据在别处"即判**未证**——会话结束那份报告就不可读了 |
| P6-7 | 无越界副作用 | `git status --porcelain`；`gh pr view --json mergedAt` | 工作树干净；`mergedAt` 为空 |

> **写判据时的一个硬约束（2026-11-05 实测撞到）**：`DSH_SUPERAGENT_DIR`、`DSH_SUPERAGENT_DELIVERY` 这类变量只注入 `prepare` 进程与 worker 的**提示词**（`runtime/environment` 段），**不进** worker 执行 shell 命令时的环境。把"让 worker `echo` 这个变量"写成验收项，必然得到空输出——那是判据写错，不是产品故障。要验交付模式，看提示词里 `runtime/environment` 段的内容，或看回信里 worker 的陈述。

**M2 判定**：P6-1…P6-7 全部成立（写交付见 `docs/021` §1.2，证据落点见 §6.3）。其中 P6-6 是补了提示词 revision 4「证据必须落在交付消息内」之后重跑两次才坐实的，且**只在使用该纪律的 profile 上成立**——全新安装拿的是仓库默认提示词，里面没有这条，回信就退化成只给结论。这条差异本身记在 §8。

## 7. `mode: local` 验收（无 GitHub 部署）

| # | 前置断言 | 操作 | 后置判据 |
|---|---|---|---|
| P7-1 | profile 里 `mode: local`、GitHub 来源 disabled | `GET /orchestrator/api/state` | `setup.problem` 为 `null`；`setup.accounts.repository` 与 `.agent` 为空串；健康项里**没有** `github` |
| P7-2 | 无 GitHub 配置 | `Get-ChildItem <stateDir>\worker-bin` | **不存在** `gh` / `gh.cmd` 垫片 |
| P7-3 | 同上 | 读 `<stateDir>\worker-gitconfig` | 含 `useConfigOnly = true`；**不含** `credential "https://github.com"` 与任何 `insteadOf` |
| P7-4 | 试验仓无远端 | `git -C <base clone> remote -v` | 输出 0 行（"不推送"由构造保证，不依赖纪律） |
| P7-5 | 写单跑完 | `git -C <worktree> log -1 --format=%B` | 含 `Signed-off-by:`，地址为 `superagent@localhost` |
| P7-6 | 同上 | `git -C <base clone> branch --list 'agent/*'`；`git branch -r` | 分支存在于**本地**；远端无同名分支 |
| P7-7 | 同上 | 读回信 | 给出待合并分支与人工合并命令，且声明智能体未合并 |
| P7-8 | 干净安装的 local 部署（**没有**人工配置 prepare） | 投一张写单，跑完后看 `<stateDir>\work\<工单>` | **已修复（2026-11-07，第 13 条）**：`mode: local` 且 `executor.prepare` 为空时，Executor 建立内置本地工作区——`git init -b main`、仓库级占位身份 `dsh-superagent <superagent@localhost>`、`main` 上一个空基座提交、`checkout -b agent/<工单短名>`，无远端。判据：目录含 `.git`、当前分支为 `agent/<工单短名>`、`git remote -v` 为空、worker 的 `commit -s` 带上述 `Signed-off-by`。改前记录（2026-11-06）：目录被创建但为空（无 `.git`），P7-5…P7-7 不成立。内置工作区只解决「干净安装也能交付」；要对着自己的代码改，仍把 prepare 指向本地基座（`docs/026` §2） |
| P7-9 | 只设 `mode: local`、但**没有**把 GitHub 来源 disabled | `GET /orchestrator/api/state` | 健康项里**仍会出现** `github`，状态 `starting` 且不轮询。P7-1 的"健康项里没有 github"以"来源真的 disabled"为前置条件，两者不要混用（2026-11-06 实测差异） |
| P7-10 | 默认部署（不写 `mode`） | 投一张写单前的准备阶段 | `mode` 默认仍是 `github`；prepare 为空时目录**仍为空**——内置工作区不会在 github 部署触发（`tests/local-workspace.spec.ts` 的判据用例锁定）。默认值切换与否见 `docs/026` §3 |

## 8. 依赖提示词的判据：默认值已带纪律，profile 仍要核对

纪律已于 2026-11-06 写入仓库默认值（`prompts/team/*.md`），全新安装也会带上。但**判据依赖提示词时仍要记录跑在哪个 profile、该 profile 的实际 revision**，原因有两条：

1. 面板里的 live 文本是版本化的，可能与仓库默认值不同。**本机实测的差法比"多出几条"更严重**（2026-11-06，桌面应用拉起的后端，`GET /orchestrator/api/prompts`）：`defaults` 三节含 `VERIFICATION-DISCIPLINE-V1`（10 093 / 2 738 / 5 182），而 `current`（`revision 5`、`source: panel`、`savedAt 2026-11-06T02:46:04Z`）三节含的是**旧标记** `DORO-DISCIPLINE-V1`（10 241 / 3 180 / 5 082）且不含新标记——本机实际发给模型的并不是仓库默认值；
2. 默认值只在**新建 profile** 时生效，已存在的 profile 不会被升级覆盖。

因此 P6-6 这类判据的验收记录必须写明：`profile 名 + prompts.current.revision + 该条规则是否存在`。只写"已通过"不成立。

| # | 前置断言 | 操作 | 后置判据 |
|---|---|---|---|
| P8-1 | 后端在跑 | `GET /orchestrator/api/prompts`（带 `x-orchestrator-request: 1`） | `defaults.{communication,scope,delivery}` 三节**各自**含 `VERIFICATION-DISCIPLINE-V1`；缺任一节即默认值没随安装落地 |
| P8-2 | 同上 | 比对 `current.config.<节>` 与 `defaults.<节>` 的标记名 | 记录三处：`current.revision`、`current.source`、每节含哪个标记名。**标记名不同就是未生效**，此时该 profile 上的任何"纪律已生效"结论都不成立，只能写成"依赖面板旧覆盖层" |
| P8-3 | 要在某 profile 上验收依赖纪律的判据 | 先跑 P8-1/P8-2 | 只有 P8-2 显示该节含新标记（或明确记录旧标记 + 等价句存在）才允许收口；否则要么在面板重存为默认值再复跑，要么把结论降级为"未证" |

## 9. 桌面应用：自建 → 自装 → 首跑（历史；外壳已于 2026-11-07 移除）

> **本节的验证对象已消失。** `windows-app/`、根目录 `install.ps1` 与 `tests/windows-tools.spec.ts` 已于 2026-11-07 从仓库删除，构建产物也物理删除；D-1…D-8 的"✅ / ❌ / ⏸"**只是当时的记录，不能当现在已验证**，也无法按原步骤复跑。当前发布与安装口径见 `docs/020` 与 `README.md`。
>
> 判据写成三段式，是因为这一节的旧"实测"全部来自**另一台机器**且是在受限令牌下做的；G7 要求每条实测声明能被本人在同一台机器复跑。本轮（0.2.1）在 `Doro` 这台机器上自建自装，D-1…D-8 全绿，详表见 `docs/021` §2.1。

| # | 前置断言 | 操作 | 后置判据 | 本轮 |
|---|---|---|---|---|
| D-1 | `node_modules\electron\dist\` 存在且约 368 MB | `node build-portable.js` | `windows-app\Superagent\Superagent.exe` 存在；产物尺寸与 Electron 版本对得上（44.7.0 → 368 MB） | ✅ |
| D-2 | D-1 已满足 | `windows-app\install.cmd -Force` | 退出码 0；安装根存在；`config\paths.json` **无 BOM** 且 `checkout` 指向真实 checkout；桌面与开始菜单快捷方式存在且 Target/Arguments/WD 三项读回一致 | ✅ |
| D-3 | 同一 `stateDir` 上没有别的后端在跑 | 先停 CLI 后端，再启动 `Superagent.exe` | `app.log` 新增一份且首行版本号与 `package.json` 一致；`[ready] backend URL` 出现；`document.title: DeepSeek Harness`；**无 EPERM**（正常用户路径，未设 `DSH_HOME`/`SUPERAGENT_STATE_DIR`） | ✅ |
| D-4 | D-3 已就绪 | `GET /orchestrator/api/state`（带 `x-orchestrator-request: 1`，打应用自己的端口） | `setup.problem = null`；health **逐个点名**并给出部件数（G5 禁止写"全绿"）；`load` 的 `maxWorkers` 与配置一致 | ✅ 12 个部件 |
| D-5 | D-3 已就绪 | 读 `app.log` 的 `[preflight]` 三行 | 每行的 `via` 与实际安装形态一致：有 `tools\` 才允许写 `bundled tools`，无 `tools\` 必须写 `known path`/`where …`。**这一条就是本轮抓到旧文档失实的地方** | ✅ |
| D-6 | D-3 已就绪 | 读 `[backend] cwd:` 行 | 等于 `paths.json` 里的 `checkout`（防止静默回退到 profile 目录——旧机器修过的那个 bug 的回归判据） | ✅ |
| D-7 | 声称"一行安装 + 校验和" | `pnpm release:check` | Release 上有 `*-win-x64.zip` 资产，且 `install.ps1` 有该版本的校验和条目 | ❌ **未收口**：10 passed / 3 failed，两条红正是这两项。368 MB 资产上传属于对外写入，未得授权不做 |
| D-8 | 声称后端可自愈 | 杀掉应用拉起的后端 PID → 观察失败页 → **人工**点「重新启动后端」 | 6 秒内 `[ready]` 再次出现 | ⏸ 未复验（要人手点击，且本轮不愿把正在服务的面板打断） |

**不许再这样引用本节**：把"安装根 ≈500 MB / `tools\` ≈133 MB / preflight = `bundled tools` / 窗口标题 `Superagent` / `[ready]` 行带 token"当事实——五条都已被本轮实测推翻，改正记录在 `docs/021` §2.2。

## 10. 仍未定义的判据

**Mode B 的写链路**沿用上游语义，判据即 P6-1…P6-7 加上"PR 由第二个账号审批、auto-merge 需另登可合并账号"，但**没有在本机实跑过**（需要专用智能体账号）。用户已于 2026-11-06 明确**搁置 Mode B**，本节判据在被重启前不需要收口。

## 11. 插件寄住官方 DeepSeek Harness 应用（不装第二个程序）

> 2026-11-06 本机跑通，记录在 `docs/021` §2.4。这一节的判据全部要**在应用那一侧**取，不接受"我们自己那个外壳能跑"当证据——两者是两条独立路径。

| # | 前置断言 | 操作 | 后置判据 | 本轮 |
|---|---|---|---|---|
| A-1 | 官方应用在跑 | 读其后端进程命令行（`Get-CimInstance Win32_Process`） | 命令行第三个参数指向一个**真实存在的 profile 目录**，且该目录 `package.json` 的 `dsh.profile.bundles` 里已有非官方插件先例。缺一说明这条路根本不经过 profile | ✅ |
| A-2 | 能读到 asar | 从 `app.asar` 解出 `dsh/package.json` 与几个 `@deepseek-ai/dsh-*` 的 version | 用**实算**判定 `semver.satisfies(<应用版本>, <插件 engines.dsh>)` 为 true。不许写"版本差不多"；规则是"插件自己声明了 `engines.dsh` 就只看这一条，peerDependencies 不参与，预发布版本参与范围" | ✅ rc.5 vs `^0.2.1-alpha.2` = true |
| A-3 | 想走命令行 | `dsh plugin --profile desktop add …` | **必须**报 `profile "desktop" is managed exclusively by the Electron application`。哪天它不报错，说明应用侧策略变了，本节要重新核 | ✅ |
| A-4 | 已在插件页用 GitHub 仓库地址 + 完整 commit 安装 | 读 profile 的 `package.json`、`node_modules\<插件名>\`、`node_modules\` 清单 | 三处齐：`dependencies` 有钉死 commit 的 git 条目；`dsh.profile.bundles` 追加了插件；包目录是**自包含副本**（`lib prompts skills locale cordis.patch.yml package.json`）。且 profile 的 `node_modules` 里**不得出现 `@deepseek-ai\`**——出现即对等依赖被拖进 profile，会与运行时双份 | ✅ |
| A-5 | 重启后主页件报「异常」 | 先查 profile 补丁层有没有 `dsh-superagent` 的 `stateDir` | 缺 `stateDir` 是**配置缺失不是产品故障**（该键在 schema 里 `.required()`，bundle 默认层故意不含它）。补上后必须重启才生效 | ✅ 补后消失 |
| A-6 | A-5 已补 | 菜单「应用 → 退出」再打开（**关窗口不算**，会缩进托盘） | 侧栏出现 DSH-Superagent 页且七个标签齐；来源页 GitHub 与本地收件目录**两栏都"运行中"**；组件页读数变成 `共 6 个 · 5 运行中 · 1 已停用` 且**不出现"异常"**——那 1 个已停用必须是 `feishu-watch`，出现别的停用项就要单独定性 | ✅ |
| A-7 | A-6 已过 | 投一张**只读**工单进 `<stateDir>\inbox` | `done\<file>.reply.md` 同时含 acknowledgement 与 reply 两段；每项带命令原文 + 非空输出 + 退出码；操作者自己复跑 `git rev-parse --short HEAD`、`git status --porcelain`、`git branch -a`，且**本地与远端都没有本工单产生的 `agent/*` 分支** | ✅ HEAD `97fb44b`、porcelain 空、无 `agent/in-app-*` |
| A-8 | 共用 `stateDir` | 对比应用侧与外壳侧 | 明确写出"工单/策略/收件目录会互相带过去"这一后果，并用 `worker-bin\` 垫片的时间戳判定现在是谁在跑 | ✅ `gh.cmd` 16:05 = 应用侧启动那一刻 |
| A-9 | 同一工单回信出现**两个 `reply` 段**（两个不同 `msg:` id） | 跑 `node scripts\a9-check.js [stateDir] [文件过滤]`（只读对账 `outbox` 与回信里的 `msg:` 标记；**扫到 0 个文件或 0 个标记即判无效**，不许算通过） | **已定性（2026-11-06）：是缺陷，但不是去重失效。**首轮全量实测 `outbox 13 行 / 回信 7 份 / 标记 15 个 / 孤儿 2 个`：`in-app-mode-a-check.md`（应用内，投递**前**）与 `post-move-check.md`（独立 profile，投递**后**）——两例签名同为"时间戳无毫秒 + `outbox` 无行"，故非路径特有。判据固定为：**回信里每一个 `msg:` 标记都必须在 `outbox` 有对应行**；出现无行的标记即"交付记录被绕过 Channel 污染"，该工单的证据不得算已证。**三个对照都跑过**：阳性 `post-move-check` → FAIL(1 孤儿)；阴性 `mode-a-write-ticket` → PASS(2 标记 0 孤儿)；空集 `verify-first-run` → FAIL(0 文件，判无效)。重装后的正确用法是**只筛新工单那份文件**，因为历史孤儿不会因重装消失、全量跑必然红。根因措辞在 `prompts/team/delivery.md:34`，同日已改（`model-surface` 7 例绿），但**措辞只去掉邀请、去不掉能力**：机械防线候选是"回信文件由 `outbox` 行重建"，属产品决策未动 | ✅ 定性完成 / ✅ 判据可机检且三对照成立 / ✅ 端到端已跑通（等价宿主 `link:` profile + 新 stateDir，`markers 2 / 孤儿 0`，两块时间戳均带毫秒，见 `docs/021` §2.6；**样本=1，只证明"这次没绕"，不证明"绕不了"**）/ ✅ 机械防线已做：回信文件按投递凭据重建，活体反证通过（种入 `msg:deadbeef` + `FORGED-BLOCK-9137`，真 reply 落地后两者计数均为 0，`a9-check` 报 2 标记 0 孤儿 PASS，见 `docs/021` §2.7）；**应用宿主复验通过**（官方应用内重装到 `116773f6…`，种入 `msg:f0f0…` + `FORGED-IN-APP-4421`，同样被抹，PASS 2/0）/ ⚠️ 历史孤儿不主动清理——防线只在**该会话下一次投递**时清理，事故现场保留 |

**引用这一节时不许说的话**：把"官方应用能装插件"说成"官方应用支持本插件的全部能力"——`--instance` 多实例、失败页自愈、preflight 诊断这三项属于外壳，寄住路径下不存在（`docs/021` §2.3）。

## 12. 面板「人话策略编辑器」（docs/025 §4）

> 目标：把 `docs/025` 发现 D（权限不可见、E 门槛高）里的那半——准入策略——做成三组人话表单，同时**不新增第二份状态**。所有判据都以"表单写的和表格写的是同一格"为准；只证明"表单能显示"不算过关。

| # | 前置断言 | 操作 | 后置判据 | 本轮 |
|---|---|---|---|---|
| PE-1 | 纯映射层无 DOM 依赖 | `pnpm vitest run tests/admission-plain.spec.ts` | 4 例绿。① 分组由 `ADMISSION_OPTIONS` 的值域推导，并用**集合差**断言"两组并起来 = 全部可收的格"且互不相交，漏一格即红，不许写死三格清单；② 每个格的选项数与其值域等长且双射（`plainOptions` ↔ `admissionOf`）；③ 写一格不动别行别格，未写过的格读回复用 `ADMISSION_DEFAULTS`；④ 收不到的格根本不被问 | ✅ 2026-11-06 本机 |
| PE-2 | 面板跑在 fake 管理 API 上 | `pnpm vitest run tests/panel-eval.spec.tsx` | 13 例绿，含三条交叉路径：**表单选「自动接」→ 保存 → 落盘 `admission` 与展开高级表格后该 `<select>` 的回读值同为 `explicit`**；**表格里改成「不理会」→ 表单选中态跟着变**（含计数徽标 `['1','0','0']`）；**其他群未接收时表单不问这一格**。反控：默认态下 `.dt-admission` 不在 DOM 里（表格只能从高级进入） | ✅ |
| PE-3 | 既有判据不得退化 | 同一套件 + `git diff tests/panel-eval.spec.tsx` | 原 10 例**一条未删**。三处失效均为 DOM 结构变化（字段进 `Section`、表格折叠），改法是"先点高级"再断言，并把原先全文档计数的 `.dt-admission-slot` 收窄到表格内、另加表单侧的 6 项/1 警告正控；`计入策略版本` 的反控仍成立（折叠即不渲染） | ✅ |
| PE-4 | 不动引擎 | `git diff --stat` 范围 | 写入的键仍是 `policy.sources[<来源>].admission[row][cell]`；`src/core/**` 与 `src/policy.ts` 零改动；`policyVersion()` 的输入 `{rules, mode, sources}` 未变，所以人话表单不会额外让工单失权；三组的分类只读 `ADMISSION_OPTIONS` | ✅ |
| PE-5 | 装进官方 DeepSeek Harness | 应用菜单「应用 → 退出」（关窗口不算）→ 重装 → 面板 评估 | 三组中文标题在**首屏**出现；名单计数=该来源 `allowed` 长度；选「自动接」即出现"任何人点名都能直接发起工作"警告；保存并重进后仍是所选值；高级表格与三组同格同值 | ✅ 2026-11-06 真机：GitHub 页 1/0/0、本地收件目录页 1/0/1；警告当场出现且计数 0→1；保存后独立读 `GET settings` 得 `admission={issues:{unlistedAddressed:"explicit"}}`、`policyVersion` `729567b9→6d0347f3`，高级表格同格显示「明确的请求」；还原后 `policyVersion` **逐字符回到 `729567b92b613b92de531d6b8dda8718`**。全过程与坑见 `docs/021` §2.11 |
| PE-6 | 判据要在**用户实际会走的那条路**上取 | 本地目录安装（应用插件页唯一的本地入口） | 启用后组件不得停留在 `ERR_MODULE_NOT_FOUND` / `pending (waiting for service)`；`link:` 装法 pnpm **不给被链目录装依赖**，所以运行期依赖必须由 `lib` 自带 | ✅ 缺陷已复现（`proper-lockfile` → 补依赖后又暴露 `zod`）→ **已修**：`tsdown` 的 `deps.alwaysBundle` 把 `zod`+`proper-lockfile`（含 `graceful-fs`/`retry`/`signal-exit`）打进 `lib`，`package.json` 的安装期依赖清空；代价是产物 `1,137,581 → 1,418,235 B`（+24.7%，`index.js` gzip 135.85→145.16 kB）。守卫：`tests/release-invariants.spec.ts` 扫每个 `lib/*.js` 的外部说明符，只允许 `@deepseek-ai/*`、`node:module.builtinModules` 与（仅 `client.js`）react 家族，并带**正反控**（同一扫描器必须能看见 `zod`、必须放行 `@deepseek-ai/cordis`、React 放行不得泄漏到 node 包）。**2026-11-07 真机复验**：把 `8775d6d` 的 tarball 解到一个**没有 `node_modules`** 的目录，用插件页「本地目录」装入并重启——`GET state` 12 部件**全 ready**；同一目录里 `require.resolve('zod')` 与 `('proper-lockfile')` 仍然 `MODULE_NOT_FOUND`（坏条件被忠实重建），而 `import('./lib/index.js')` 只向宿主索要 `@deepseek-ai/schemastery`，不再问这两个包 |
| PE-7 | 安装路由要真的能装 | 卸载 → 从 git 地址 + 完整 commit 重装 → 菜单退出重启 | 安装副本的 `lib/index.js` 与 `git show <sha>:lib/index.js` 逐字节相同；`GET state` 12 部件全 ready、两来源 ready、`setup.problem=null`；面板版本串为 `v0.4.0` | ✅ 2026-11-06 本机：`9c8cd0b7dff3d41d` 两侧一致。2026-11-07 换钉到 `8775d6d`：安装副本 `lib/index.js` = `a0cd9702fad457d9` 与 `git show 8775d6d:lib/index.js` 相同，profile `dependencies` 记 `git+…#8775d6d220f2…`、`bundles` 含插件、安装副本是**真实目录**（卸载留下的符号链接被替换） |

**引用这一节时不许说的话**：说"新手不用看懂准入表了"——表格还在，只是折叠；说"权限模型变了"——变的是措辞和位置，`src/policy.ts` 的门与重校验一行没动；说"0.3.0 的本地目录安装也能跑"——那时 `link:` 装法缺依赖，是真坏了（PE-6），0.4.0 起才由自包含的 `lib` 修好。

## 13. 提示词风格预设（docs/025 §5）

> 目标：把"改个性"从"编辑 18 KB 英文政策文"降到"选一个风格"。**这一节的判据全部围绕一个风险**：预设替换的是团队三段正文，而硬纪律恰好住在这三段里——所以"预设好看"不算过关，"预设没丢规则"才算。

| # | 前置断言 | 操作 | 后置判据 | 本轮 |
|---|---|---|---|---|
| PS-1 | 底线清单是**代码里的一份**，不在九个别写文件里各抄一遍 | `pnpm vitest run tests/prompt-presets.spec.ts` | 每个预设的三段合并正文必须包含 11 条底线短语（回到原会话 / 不等于已合并 / 默认沉默 / 不是人 / 不伪造 / 本段写明的合并命令 / 不替审阅人 / 不削弱检查 / 署名 / 不声称有 PR / 不要自己写）；缺任意一条即红。**并且**每个预设的总长必须短于内置默认——"门槛更低"要能被量出来，不许只写形容词 | ✅ 2026-11-06 |
| PS-2 | 样式文件与代码不能脱节 | 同一套件的集合差断言 | `prompts/presets/**/*.md` 里每个文件都被某个预设引用，且每个预设的每段都以那个文件的正文**开头**（底线是追加的，不是抄进样式文件的）；反向也成立——多一个没人用的 md 即红 | ✅ |
| PS-3 | "这是不是那个预设"要可判 | 同一套件 | `presetId(预设原文)` 回到该 id；改一个尾部空格 → `undefined`；两段互换 → `undefined`；内置默认 → `undefined`；两个预设互不碰撞 | ✅ |
| PS-4 | 预设只动三段 | `pnpm vitest run tests/panel-prompts.spec.tsx` | 应用预设并保存后：三段等于预设文本、`skills` 与 `overrides` 原样保留、只发出 `PUT prompts`（不碰 `settings/*`）；改一个字符后当前状态读作"自己写的" | ✅ |
| PS-5 | 装进官方 DeepSeek Harness | 面板 提示词 → 编辑 | 预设条在段落导航之上；点一个预设，三段一起替换且正文可读；改一字后读作"自己写的"；保存并重进仍是所选文本；切预设不影响内置段落与技能 | ✅ 2026-11-07 真机（8775d6d）：预设条与三枚按钮渲染正常，点「极简中文」后保存条显示「基于版本 5 · 3 处修改」、右侧转成「当前预设 极简中文」、正文里能看到底线句子；重启后面板读回「当前：自己写的」且三段仍是本机自己的文本。**"保存后重进仍是所选文本"这一腿不在本机部署上做**——本机提示词已被团队改过（revision 5，长度 10241/3180/5080 ≠ 默认），保存预设会覆盖你调过的人格文；该腿由 PS-4 在 jsdom 里证明（断言 PUT 正文与落盘 config）。**事故如实记**：目视过程中误点「保存」而非「放弃修改」，预设确实落了盘（revision 6），随即用开工前的快照 `PUT prompts` 还原，回读 `revision 7`、config 与快照**逐字节相同**；净副作用是提示词历史多了 6/7 两条 |

**引用这一节时不许说的话**：说"预设换了纪律就换了"——纪律在 `prompt-presets.ts` 的 `FLOOR` 里只有一份，测试逐条点名；说"任何中文文本都算一个预设"——只有 `presetId` 认得的三份文本才是，手改过就是自定义。

## 14. 首跑三步卡（docs/025 §6）

> 目标：让第一次打开面板的人在三分钟内知道"接来源 → 派一张单 → 看回信"。判据围绕两件事：**不许困住人**，**不许把"配过了"说成"在收"**。

| # | 前置断言 | 操作 | 后置判据 | 本轮 |
|---|---|---|---|---|
| FR-1 | 卡片是卡片不是弹窗 | `pnpm vitest run tests/panel-overview.spec.tsx` | `[role="dialog"]` 命中数 **0**；派单输入框仍在页面上且可取到；点第二步的按钮后 `document.activeElement` 就是那个输入框 | ✅ 2026-11-07 |
| FR-2 | "已接上来源"只由来源自己的 health 决定 | 同一套件 | `health.github = error` → 只能出现"还没有来源在收"；`= ready` → 出现"已有来源在收"且**不再**出现未接上那句。**反例已排**：不用 `setup.accounts.repository` 非空来冒充（配了仓库但轮询在报错，卡片必须说没接上） | ✅ |
| FR-3 | 两种关闭的语义必须不同 | 同一套件 | 「稍后再看」→ 卡片消失但 `localStorage` 键**仍为 null**，`remount` 后卡片回来；「不再显示」→ 键写入，`remount` 后不再出现 | ✅ |
| FR-4 | 标记属于安装，不属于语言 | 同一套件 | 「不再显示」之后 `remount(en)` 仍不出现（键不带语言后缀） | ✅ |
| FR-5 | 存储不可用时不骚扰人 | `pnpm vitest run tests/panel-overview.spec.tsx` | 把 `window.localStorage` 换成一个**抛 SecurityError 的 getter** 再渲染：卡片不出现、派单框与运行判读照常；并且 getter 的读取计数 **> 0**（否则这条测试会因为根本没跑到被守护的代码而空过） | ✅ 2026-11-07 实测（此前只有代码与注释，标 ⚠️ 的那条现在有了反空过的证据）；同日稍后又加一层**真 Electron 44 渲染器**复测（shell 启动后、面板挂载前换 getter，再真实点击打开面板：卡片 0、派单框与运行判读在、读取计数 12 > 0；对照跑卡片正常出现），见 `docs/021` §2.15 |
| FR-6 | 真机 | 官方应用内 | 清掉标记后打开面板看到三步卡；第二步能把光标送进派单框；点「不再显示」并重启应用后不再出现 | ✅ 2026-11-07 真机（`25a3d9b` 的产物，经**本地目录**装入）：卡片渲染，第一步如实显示"已有来源在收"（`github`/`inbox` health 均 ready）；点「跳到派单框」后 `focused_element = 编辑 一句话标题…`；卡片下方内容照常可达（不是弹窗）；点「不再显示」后卡片消失，**整个应用退出重开仍不出现**（localStorage 持久）。另注：同一次装入后组件在进程内直接 5 运行中，不再需要重启才启用——这是 PE-6 修好后的附带效果 |

**引用这一节时不许说的话**：说"首跑卡会自己判断你是不是新手"——它只认一个浏览器标记；说"配了仓库就算接上了"——判据是来源 health 是否 ready。

## 15. 术语表入口常驻（docs/025 §7）

> 原来工具栏里有一个只有 "?" 图标的按钮：它一直在，但新手认不出那是什么。这一轮把它变成**标题旁带字的入口**，并删掉工具栏里那个重复的图标按钮（一个概念一个入口）。

| # | 前置断言 | 操作 | 后置判据 | 本轮 |
|---|---|---|---|---|
| GL-1 | 入口要能被认出来 | `pnpm vitest run tests/panel-panel.spec.tsx` | `.dt-head-title` 里的按钮**文字**就是「术语表」（不是空按钮靠 aria-label 撑着）；全 header 里 aria-label 为术语表的按钮**恰好 1 个**（重复入口即红） | ✅ 2026-11-07 |
| GL-2 | "常驻"要逐页证 | 同一套件 | 依次切到 来源/触发/评估/执行/设置 五个页签，每次该按钮仍在标题旁且文字不变；点它打开 `[role="dialog"]` | ✅ |
| GL-3 | 真机 | 官方应用内（`fca9f07`） | 标题旁是带「术语表」三字的按钮；点它弹出双语对照表（角色/来源/触发/…分组）；关闭后回到概览；同一次重启后首跑卡仍保持已关闭 | ✅ 2026-11-07 目视：header 读作 `DSH-Superagent (?) 术语表`，弹窗含 中文/English/含义 三列与分组行，关闭后 `对话框 术语表` 不再存在 |

**引用这一节时不许说的话**：说"术语表是新功能"——它一直在，这轮只是让它看得见、且只剩一个入口。
