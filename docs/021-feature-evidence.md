# 021 功能 ↔ 代码 ↔ 测试 ↔ 实测证据

> 发布前给自己的最后一道检查：**宣传里说的每一项，都要能在代码、测试或真实运行记录里找到对应证据**。
> 这张表也方便别人审查："你说它能做 X，我怎么自己验一遍"。
>
> 证据类型：**单测**＝自动化测试；**实测**＝本机真实运行（日志/面板/数据库可查）；**契约**＝由测试锁定的不变量。

## 1. 核心工作流

| 声称的能力 | 代码 | 证据 |
|---|---|---|
| 监听一个 GitHub 仓库，把获授权请求变成工单 | `src/sources/github.ts`、`src/admission.ts` | 单测：`tests/sources.spec.ts`、`tests/policy.spec.ts`；实测：触发/决策/工单记录 |
| 单人单账号派单（Mode A：本地收件目录） | `src/sources/inbox.ts`、`tests/inbox.spec.ts` | 单测：`tests/inbox.spec.ts`（12）；契约：`tests/bundle-patch.spec.ts` 含 inbox 插入项；实测：见本文件 §1.1 |
| 程序层过滤 + 语义层评估两级 | `src/admission.ts`、`src/app/assessment.ts` | 单测：`tests/assessment*.spec.ts`、`tests/policy.spec.ts` |
| 工单在独立 Session 执行并回贴原处 | `src/executor/dsh.ts`、`src/app/outbox.ts` | 单测：`tests/executor*.spec.ts`、`tests/outbox*.spec.ts`；实测：一次完整工单从触发到 PR |
| 面板可见触发/评估/执行/回复 | `src/client/*`、`src/app/http.ts` | 单测：`tests/panel-*.spec.tsx`；实测：`GET /orchestrator/api/{state,sources,settings,overview}` 均 200 |

### 1.1 Mode A 首单端到端（本机实跑，2026-11-05）

> 命题：**不注册第二个 GitHub 账号也能派单并拿到交付**。这是 Mode A 分叉存在的理由，所以单独记录。

| 环节 | 磁盘事实 |
|---|---|
| 投放 | 工单文件写入 `<stateDir>\inbox\`（默认 `inbox/`，`done/` 为归档区）；面板健康项 `inbox` = `ready`，形如 `0 files, N archived, 0 failed` |
| 收录 → 工单 | Trigger 建立 → 决策 `accept / explicit` → Ticket；`GET /orchestrator/api/state` 的 `setup.accounts.repository` 指向试验仓 |
| 确认回信 | `<stateDir>\inbox\done\<file>.reply.md` 出现 `**acknowledgement · <ISO> · <file>**` 段，逐条复述任务与完成判据 |
| 干活目录 | `prepare` 走本地 worktree（不联网 clone），工作树落在 `<stateDir>\work\<ticket-name>-<id>`，分支 `agent/<工单短名>` |
| 交付 | 同一 `.reply.md` 追加 `**reply · <ISO> · <file>**` 段，三项检查（分支名 / `git log --oneline -1` / 目录第一层）各自带非空输出，末行「链路验证通过」 |
| 零副作用 | 工作区无改动、未提交、未 push、未开 PR；远端只有 `origin/main` |
| 失败也是证据 | 额度未恢复时同一链路停在 `Assessment timed out`，被值守如实记成 `evals` 部件 `error` 并告警一次——不是误判成进程故障 |

复现：把只读任务写成 `.md` 丢进 `<stateDir>\inbox\`，一分钟内看 `done\<file>.reply.md`；健康面 `GET /orchestrator/api/state` 的 `health.inbox`。

### 1.2 Mode A 写链路端到端（本机实跑，2026-11-05，里程碑 M2）

> 命题：**收件目录派单也能走完整写链路**——改动、提交、推送、开 PR、回信带证据，且**不需要第二个 GitHub 账号、不需要任何新代码**。

| 环节 | 磁盘 / API 事实 |
|---|---|
| 投放与收录 | `mode-a-write-ticket.md` 移入 `done\`；确认回信 `2026-11-05T09:43:35Z` 准确复述 5 项判据与禁止边界 |
| 工作树 | `<stateDir>\work\mode-a-write-verify-9c63774afbb6`，分支 `agent/mode-a-write-verify-9c63774afbb6`，由本地基座 `git worktree add` 建立（prepare 全程不联网） |
| 提交 | `f09c0a1 docs(readme): append Mode A write-path verification section (mode-a-write-verify-9c63774afbb6)`，含 `Signed-off-by:`（DCO） |
| 改动范围 | `git diff --name-only main...HEAD` **恰好只有** `README.md` |
| 推送 | `origin/agent/mode-a-write-verify-9c63774afbb6` 存在；`origin/main` 仍是 1 个提交 `2c25548`，未被污染 |
| PR | [#1](https://github.com/ReSerendipity/superagent-demo/pull/1)：`state=OPEN`、`baseRefName=main`、`headRefName=agent/mode-a-write-verify-9c63774afbb6`、`author=ReSerendipity`、`autoMergeRequest=null`、`mergeable=MERGEABLE`、1 个提交 |
| 交付 | 回信 `2026-11-05T09:53:16Z`（约 10 分钟），末行「Mode A 写链路验证通过」并给出 PR 编号与 URL |
| 智能体身份 | `GH_CONFIG_DIR=<stateDir>\gh-config` 下 `gh api user --jq .login` = `ReSerendipity`，**与仓主同一账号**——Mode A 的定义性属性，此处为直接证据 |

**这条链路今天才成立的原因不是代码**：`src/app/execution-environment.ts` 的 `environmentOf()` 遍历**所有已启用的 Source**而不是工单来源，所以只要 GitHub Source 处于启用状态，`DSH_SUPERAGENT_GITHUB_REPOSITORY / _ACCOUNT / _COMMIT_EMAIL` 就在 inbox 工单的 worker 环境里；`prompts/work.md` 又规定"没有 PR 的代码改动不算 ready"。缺的从来是实测与判据。

**实测暴露的一个真实缺陷**：回信**没有**按工单要求逐项给出命令与输出，而是写"完整证据在工单内部报告"。live 提示词的纪律段落本来就有"证据必须可复核、不得只靠自己的总结"，这属于**违反既有规则**而非缺规则——但规则没写"证据必须落在哪"。Mode A 下 `done\<file>.reply.md` 是唯一持久载体，内部报告随会话结束即不可读，所以证据一旦不进回信就等于审计链断裂。已作为 revision 4 追加一条（见 §3.2）。

**工单收口（2026-11-06）**：这张单在面板里以「停止」结束，待处理归零，Session 与执行目录保留。**PR #1 保持 open，没有合并**——按本项目的规则，智能体不得以自己的账号合并自己开的 PR，验收以 PR 页面上的人工合并为准。写链路的四项证据（分支、提交、PR 状态、回信）已在 `docs/022` P6-1…P6-7 与本表逐项复现。


## 2. 桌面应用（外壳已于 2026-11-07 移除，本节为历史记录）

> **事实记录（2026-11-07）**：`windows-app/`、根目录 `install.ps1` 与 `tests/windows-tools.spec.ts` 已从仓库删除，构建产物也已物理删除。**以下 §2 全部内容只作历史，不能再复跑**；保留是为了说明当年验过什么，不是「现在仍然验证过」。

本节原先所有"实测"都出自移植负责人（Check-mj）的机器，而且那一次是在**受限令牌**下做的（`DSH_HOME` 与 `SUPERAGENT_STATE_DIR` 指向临时目录，见原 §12.2 第一条）。2026-11-06 本机重做了一遍：**自己构建 → 自己安装 → 正常用户双击路径首跑**，因此下面分成三张表：本轮亲测、本轮推翻的旧声称、本轮没跑只能继续引用的旧记录。

判据口径：本轮的原始载体是 `<userData>\app.log`（本机第一份，6.8 KB）与安装根目录本身，命令与输出抄录在下面，任何人在同一台机器上可复跑。

### 2.1 本轮亲测（版本 0.2.1，2026-11-06）

| 声称的能力 | 代码 | 本轮实测证据 |
|---|---|---|
| 构建只需要 Node | `windows-app/build-portable.js` | `node build-portable.js` → `windows-app\Superagent\`（368 MB，`Superagent.exe` 246 302 208 字节）。前置坑：`npm install` 1 秒结束且不下载 Electron 二进制，必须 `set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` 后补跑 `node node_modules\electron\install.js` |
| 双击即用：外壳自己拉起后端 | `main.js`（`startBackend`） | `[backend] start: "C:\Program Files\nodejs\node.exe" …\@deepseek-ai\dsh\lib\bin.js --profile superagent --patch <userData>\runtime.patch.yml --no-open` → `[backend] pid 16412` → `[ready] backend URL: http://127.0.0.1:13393/ (10379ms)` |
| 正常用户路径能落到真实 `%USERPROFILE%\.dsh` | `main.js`（userData 解析） | `[app] userData: C:\Users\Doro\AppData\Roaming\Superagent`；本轮**未**设 `DSH_HOME`/`SUPERAGENT_STATE_DIR`；全程无 EPERM，日志里没有任何错误行 |
| 面板真的渲染（不是白屏） | `main.js`（`watchForBlankPage`、`document.title` 探针） | 先 `[ui] document.title: DSH-Superagent`（内置加载页），`[ready]` 后 `[ui] did-finish-load: http://127.0.0.1:13393/` → `[ui] document.title: DeepSeek Harness` |
| 后端起来即已配置完成、健康全项就绪 | `src/app/setup.ts`、`src/app/health.ts` | 应用拉起的那个后端：`GET /orchestrator/api/state`（带 `x-orchestrator-request: 1`）**HTTP 200**、`setup.problem = null`、`paused = false`、`masterId = orchestrator-ffd54f60a990649cfe378b57447f4fca`、`load = {"running":0,"queued":0,"maxWorkers":3}`；**12 个 health 部件逐个 ready**：`runtime`（Orchestrator is ready）、`relay`/`notice`/`launch`/`delivery`/`assessment`/`reply`（Nothing waiting）、`evals`（No unavailable Eval in the last hour）、`models`（No managed Session is waiting on a model budget retry）、`router`（one Router Session）、`inbox`（0 files, 0 archived, 0 failed）、`github`（0 notifications; next poll ≥ 60s） |
| 后端 `cwd` 由安装记录解析 | `install.ps1` 写 `config\paths.json`，`main.js` 读 | `[backend] cwd: C:\Users\Doro\APP\repository\dsh-superagent`（搬家后的新位置，见 CHANGELOG 0.2.1）；`paths.json` 无 BOM，三键齐全 `{"checkout","installRoot","installed":"2026-11-06T12:03:53.4295515+08:00"}` |
| 端口由应用覆盖成 OS 分配 | `runtime.patch.yml`（`port: 0`） | 本轮实际端口 **13393**；`3082` 无监听（CLI 后端已先停，见下条）；overlay 首行写明 `# Generated by Superagent desktop — DO NOT EDIT.` |
| 一个 `stateDir` 只允许一个后端 | `src/infra/environment.ts` 侧的单实例锁 | 先 `stop` CLI 后端才启动应用；`<stateDir>.lock` 在应用运行期存在（`C:\Users\Doro\.dsh\state\superagent.lock`） |
| 启动期先探孤儿后端 | `main.js`（orphan 探测） | `[health] no orphan backend found`（CLI 已停，所以确实没有可收养的），随后自建新后端 |
| 安装器可重复执行 | `windows-app\install.cmd` → `install.ps1` | `install.cmd -Force` 退出码 0；安装根 `%LOCALAPPDATA%\Programs\Superagent` 存在，**368 MB**（与构建产物同尺寸），`resources\` 266 KB |
| 快捷方式 | `install.ps1` 的 `$links` | 两处都在，文件名是 **`DSH-Superagent.lnk`**：`C:\Users\Doro\Desktop\DSH-Superagent.lnk` 与 `%APPDATA%\Microsoft\Windows\Start Menu\Programs\DSH-Superagent\DSH-Superagent.lnk`；读回 Target=`…\Programs\Superagent\Superagent.exe`、Arguments=`--no-sandbox --disable-gpu`、WorkingDirectory=安装根 |
| preflight 找工具 | `main.js`（`resolveCliTools`，注释即"bundled tools, then PATH, then the standard locations"） | `[preflight] git: C:\Program Files\Git\cmd (known path)`、`gh: C:\Users\Doro\gh-cli\bin (where gh)`、`pwsh: C:\Program Files\PowerShell\7 (where pwsh)`、`worker git transport: HTTPS (default)`、`integrity level: unknown` |

### 2.2 本轮推翻的三条旧"实测"

| 旧声称（原文在 §3.6 / §12.1 / §13.1） | 本机事实 |
|---|---|
| 安装根 ≈500 MB，其中 `tools\` ≈133 MB（git 93 + gh 40） | 安装根 **368 MB，且没有 `tools\` 目录**；`build-portable.js` 也不生成它。旧数字来自那台机器上**人工放进**安装根的 git/gh |
| preflight 从安装自身解析：`git: <root>\tools\git\cmd (bundled tools)` | 本机三条全部回落到系统（known path / where gh / where pwsh）。**`bundled tools` 分支本机没走过**——"内置 git / gh / PowerShell 7"目前只能引用旧机器记录，不是本轮结论 |
| 窗口标题 `Superagent`；日志 `[ready] backend URL: http://127.0.0.1:<port>/?token=…` | 标题是 **`DSH-Superagent`**（`main.js` 的 `APP_TITLE`，且 `page-title-updated` 被 `preventDefault` 后强制改回）；`[ready]` 行**主动剥掉 query**（`url.replace(/\?.*$/, '')`，`did-finish-load` 也把 token 替成 `<redacted>`），所以应用日志里永远看不到 token——带 token 的 URL 是后端 stdout 的形状，不是这一行的形状 |

### 2.3 本轮未复验、只能继续引用的旧记录

| 声称的能力 | 出处 | 本轮为什么没跑 |
|---|---|---|
| 后端挂掉后自愈：失败页 →「重新启动后端」→ 6 秒恢复 | Check-mj 机器（受限令牌） | 恢复要**人手点失败页里的按钮**（`backendDownHtml` 只在 `state.downWin` 呈现），本轮没有把正在服务的面板后端杀掉做这个实验 |
| 多实例：`--instance team-b` → 独立 `stateDir` | Check-mj 机器 | 会在机器上新建一个 profile 与一份 state 目录，属于持久改动，未经确认不代为创建 |
| 装到含空格目录（`Path With Spaces`） | 移植负责人修复前后对照 | 本轮只走默认安装根，`-Root` 分支未覆盖 |
| `pnpm release:check` 校验发布资产 digest 与安装器校验值一致 | 旧记录"12 项全绿" | 本轮实跑是 **10 passed / 3 failed**：0.2.1 的 Release 没有 `*-win-x64.zip` 资产、`install.ps1` 没有 0.2.1 的校验和条目（第三条是当时工作树未干净）。这两项本身就是 §6 的已知未完成项 |
| `SIGTERM` 优雅退出、窗口状态落盘、应用二次启动只聚焦已有窗口 | Check-mj 机器 | 都要关掉用户面前的窗口，本轮未做 |
| 面板渲染截图存档 | 旧记录称"截图见 `<checkout>\windows-app\verification\`" | 该目录被 `.gitignore` 忽略（`windows-app/verification/`），只存在于旧机器；本轮证据是文本日志与 API 应答，没有截图 |

### 2.4 插件直接住进官方 DeepSeek Harness 应用（本机实跑，2026-11-06）

上面 §2.1–§2.3 都在回答"我们自己那个外壳行不行"。这一节回答的是另一个问题：**能不能不要外壳**。结论是能，而且这才是与其他插件同位的路径。

**可行性不是推断出来的**：

| 依据 | 事实 |
|---|---|
| 官方应用加载哪个 profile | 其后端进程命令行 `…app.asar\dsh\node_modules\@deepseek-ai\dsh-desktop-host\lib\index.js  …app.asar\dsh  C:\Users\<you>\.dsh\profiles\desktop`——第三个参数就是 profile 目录，且该目录里已装着一个第三方插件 `@copylee/dsh-computer-use@0.7.3` |
| 应用自带运行时版本 | 从 `app.asar` 里逐项读出：`@deepseek-ai/dsh-desktop-runtime @ 0.2.1-rc.5`、`dsh-base/dsh-web-app/dsh-agent/dsh-session/dsh-subprocess/dsh-client-ui-* @ 0.2.1-rc.5`、`cordis 4.0.5`、`schemastery 3.18.5`、node 24.21.0 |
| 兼容闸门 | `dsh-app-boot` 的 `unmetRequirements` 注释即规则："An own `engines.dsh` range decides alone and peerDependencies are ignored"，且"Prereleases participate in ranges"。本插件声明 `^0.2.1-alpha.2` → `semver.satisfies('0.2.1-rc.5','^0.2.1-alpha.2') = true`（实算，不是查表）。不满足时的行为是 `skipping profile bundle <名>: <原因>`，不是崩 |
| 客户端注入形状 | 那个能用的插件也是 `client.platform: "web"` + `client.inject: [若干 @deepseek-ai/dsh-client-*]`，与本插件同形 |
| 安装入口 | 插件页「+ 添加插件」的文案写明接受"包名、GitHub 仓库地址或本地目录路径"；`dsh-plugin-manager` 里 `parseInstallSpec` 要求本地路径必须是绝对路径，而本地目录会被写成 `link:<目录>`（开发软链），git 地址才得到自包含副本 |

**实跑记录（钉在 `db1175929bd1fcc96b4eaa408271853267ed8cd1`）**：

1. 装完 profile 的落盘形态逐项核对：`dependencies` = `{"@copylee/dsh-computer-use":"^0.7.3","dsh-superagent":"git+https://github.com/ReSerendipity/dsh-superagent.git#db11759…"}`；`dsh.profile.bundles` 末尾追加 `dsh-superagent`；`node_modules\dsh-superagent\` 含 `LICENSE README.md cordis.patch.yml lib locale package.json prompts skills`（版本 0.2.1，`prompts/team/*.md` 三节都带 `VERIFICATION-DISCIPLINE-V1`，`lib/client.js` 归属串是本构建）；**profile 的 `node_modules` 里没有 `@deepseek-ai\`**——对等依赖仍由应用运行时提供，只落了 `zod`、`proper-lockfile` 及其传递依赖 `graceful-fs/retry/signal-exit`。
2. 第一次重启后主页件 **异常**、`github-watch` 等待依赖。原因不是兼容性：`stateDir` 在插件配置 schema 里是 `.required()`，而 bundle 默认补丁层故意不含它，desktop profile 的补丁层当时还没有 `dsh-superagent` 这一条。补 `stateDir` + `dsh-superagent-inbox disabled: false` 后再重启，组件页变成 **`共 6 个 · 5 运行中 · 1 已停用`**（`DSH-Superagent` 运行中、`github-watch` 运行中、`inbox-watch` 运行中、两个 Agent 预设运行中，唯一 `已关闭` 是 `feishu-watch`——本机没有飞书机器人，符合预期）；侧栏出现「DSH-Superagent」页（介绍/概览/来源/触发/评估/执行/设置 七个标签齐），来源页 **GitHub 运行中 / 本地收件目录 运行中（24 小时到达 4）**。
3. 端到端：往 `~/.dsh/state/superagent/inbox` 投一张只读工单 `in-app-mode-a-check.md` → 1 分 45 秒后回信落 `done\…reply.md`（2 957 字节），四项各带命令原文 + 非空输出 + 退出码，并且**主动拒绝**了 `echo` 那个只进提示词的变量、给空输出补了非空旁证、如实报告了"本地比 origin 多 2 个提交"。操作者侧独立复验全部相符：HEAD `97fb44b`、`git status --porcelain` 空、`git branch -a` 里**没有任何 `agent/in-app-*` 分支**（远端仍只有 `origin/main`）、`worker-bin\gh.cmd` 的时间戳 16:05 正是应用侧后端启动那一刻重写的垫片。
4. **同一张工单的回信里出现了两个 `reply` 段——已定性，是缺陷，不是去重失效。**取证三步：

   - `src/sources/inbox.ts:69` 的写入格式是 `**${kind} · ${new Date().toISOString()} · **`，`toISOString()` 必带毫秒。回信里 ack 是 `08:06:57.791Z`、第二个 reply 是 `08:09:40.996Z`（都带毫秒），而**第一个 reply 是 `08:08:42Z`，没有毫秒**——它不是这行代码写的。
   - 只读打开 `orchestrator.sqlite` 查 `outbox` 表：`3b051e5d…`（ack）**在**、`05b57f75…`（第二个 reply）**在**、`5e2a7c91…`（第一个 reply，就是那份逐项带命令与非空输出的详版）**不在**。
   - 去重本身没坏：`replies.ts:79` 是 `key('reply', triggerId ?? ticketId, request.text)`，回复 id 把正文算进去了，两次文本不同自然得到两个 id。

   结论：**worker 自己把详版直接写进了 `done\…reply.md`，投递管线随后只投递了一份压缩复述**。它能这么做是因为两件事叠加——`inbox.ts` 的 environment 段把 `DSH_SUPERAGENT_INBOX_FILE`（任务文件名）交给 worker，而 `prompts/team/delivery.md:34` 写着"Evidence goes in the delivered message itself - for an inbox ticket **that is the reply file under done/**"，路径就是 `done/<文件名>.reply.md`，worker 手里又有文件写入工具。

   所以这是**我在 0.2.1 发出去的那句纪律文本自己造的漏洞**：它把"交付消息"和"交付消息落盘的那个文件"当成同一件事，等于授权 worker 绕过 Channel 直接改交付记录。后果有两条，都不轻：持久记录里混进了从未投递的内容；而按 `done/*.reply.md` 做审计的人会以为那份详版就是交付出去的东西。**判据脚本已落地并做了阳性对照**：`scripts/a9-check.js` 只读打开 `orchestrator.sqlite`，把 `inbox\done\*.reply.md` 里每个 `<!-- msg:X -->` 与 `outbox` 表对账，有孤儿即退出码 **1**（实测 `exit=1`）。首轮全量结果：`outbox rows: 13`、`reply files: 7`、`markers: 15`、**孤儿 2 个**——除本节的 `in-app-mode-a-check.md :: 5e2a7c91…`（08:08，排在 08:09 的投递**之前**），还有一个我今天之前没注意到的 **`post-move-check.md :: 10bd5853…`**（03:26:40 无毫秒，排在已投递的 03:23:46.484Z **之后**）。

这条第二例把结论收紧了两层：① 它发生在**独立 profile** 上，与寄住官方应用无关，不是路径特有的；② 两例的共同签名都是"时间戳无毫秒 + `outbox` 无行"，即都不是 `inbox.ts:69` 写的。因此**措辞修复只消除了"邀请"，没有消除"能力"**——worker 只要有文件写入工具就仍能改交付记录。真正的机械防线候选是把回信文件从"追加日志"改成"由 `outbox` 行重建的投影"（下次投递即覆盖外来段落），代价是 worker 自写的内容会消失——那正是目的。这属于产品决策，未动，列在下面的待选里。


**命令行装不进去**（别再试）：`dsh plugin --profile desktop add …` 报 `profile "desktop" is managed exclusively by the Electron application`。插件页是唯一入口。

**用电脑控制驱动这个对话框撞到的两件事**：`安装` 按钮那块屏幕区域被别的 topmost 窗口盖住时，点击被判定"落在目标窗口外或被遮挡"而拒绝，而截图仍能显示按钮（采集支持遮挡窗口）——本轮因此停在"由人点这一下"；以及那个输入框是受控组件，`SetValue` 写进去应用不采纳，必须真实键入。两条都写进了 `WINDOWS-SETUP` §3.8。

**代价（选这条就要接受）**：GitHub 轮询改由日常应用发起，应用退出即停，§3.1 的值守循环管不到它（它管的是 CLI 路径那份后端）；外壳那套诊断面（preflight 横幅、`app.log`、失败页「重新启动后端」、`--instance` 多实例）随外壳一起不再存在；应用升级后兼容性要重核一次，钉 commit 的 git 安装不会自动跟进。


### 2.5 外壳退役与移除（2026-11-06 本机清理 / 2026-11-07 仓库删除）

**2026-11-06 本机清理**：日常路径改成 §2.4 之后，自带外壳在这台机器上被清掉：安装根 `%LOCALAPPDATA%\Programs\Superagent`（368 MB）与构建产物 `windows-app\Superagent\`（368 MB）删除，桌面与开始菜单的两个 `DSH-Superagent.lnk` 删除（删除前确认 0 个 `Superagent.exe` 进程，且 `git ls-files windows-app/Superagent` 为空——构建产物是 gitignore 的，不在版本控制里）。

**2026-11-07 仓库删除**：`windows-app/` 的 **19 个跟踪文件**（`main.js`、`instances-window.js`、`instances.ps1`、`port-probe.js`、`tool-resolve.js`、`build-portable.js`、`install.ps1`、`install.cmd`、`README.md`、`INSTALL.md`、`preload.js`、`package.json`、`package-lock.json`、`icon.ico`、`icon.png`、`instances.example.json`、`superagent.settings.example.json`、`port-probe.test.js`、`启动 DSH-Superagent.cmd`）、根目录 `install.ps1`、`tests/windows-tools.spec.ts` 一并从版本控制移除；gitignore 的构建产物 `windows-app/Superagent/`（367.8 MB）与壳依赖 `windows-app/node_modules/`（380.6 MB）物理删除。`.gitignore` 的三条 `windows-app/` 规则删除；`package.json` 没有指向壳的 script（该项为空操作）；声明式配置示例迁到 `schema/declarative-settings.example.json`。

**仍保留的**：`%APPDATA%\Superagent\` 的 `app.log`（§2.1 的证据）作为旧证据保留；`%APPDATA%\Superagent\watchdog\` 仍由插件侧值守脚本使用，不属于外壳。

**代价要说清**：§2.1 的实测从此**不可复跑**——源码与构建脚本已不在仓库，无法按旧步骤重建。判据 D-1…D-8（`docs/022` §9）与 §3 第 3、5 条的验证对象随之消失，"✅"只表示"曾在 0.2.1 上跑通、产物已清理"，**不是现在仍然验证过**。外壳独有的三项能力（preflight 横幅、失败页重启、`--instance` 多实例）不再有任何承载体。

### 2.6 措辞修复的端到端验证（2026-11-06，绕开被抢走的前台）

应用里那份副本仍钉在 `db11759`（改前的措辞），而重装要点两下 UI——前台被别的窗口压住，坐标点击连续被拒（z-order 实测 `Qoder CN > msedge > DeepSeek Harness`），所以**换了一个等价宿主来验**：`superagent` profile 是 `link:` 指向 checkout 的，它读的就是改后的 `prompts/team/delivery.md`。

做法（全部用 `--patch` overlay，不改任何 profile 文件）：新 stateDir `~/.dsh/state/a9verify`、`mode: local`、`configPath` 指向一份只声明 `sources.inbox` 与 `policy.sources.inbox.allowed=[{id:local}]` 的种子 JSON；端口 `0` 由 OS 分配。起后端 → `setup.problem=null`、12 个 health 部件 11 ready + `github: starting`（local 模式不轮询，与实现一致）。

投一张只读工单 `a9-wording-check.md`，结果：

| 判据 | 结果 |
|---|---|
| `node scripts/a9-check.js <a9verify> a9-wording-check` | **PASS**，`outbox rows: 2 / markers: 2 / 孤儿 0`，退出码 0 |
| 两块的时间戳形态 | `10:30:57.764Z` 与 `10:31:57.812Z`——**都带毫秒**，即都出自 `inbox.ts:69`，没有第三段外来内容 |
| 工单第 1 项报出的提交号 | `53db868`，与当时 `origin/main` 一致 → 证明这个宿主读的确实是修好后的仓库 |
| 工单第 3 项（抄自己收到的指令原文） | 抄出的是**改后那句**："Evidence goes in the result text you hand back for delivery: the Channel writes it into the delivered message…"，并附了后半句 "Never write that reply file yourself…" |
| 只读承诺 | 独立复核：本地与远端都没有本工单产生的分支（`git branch -a` 与 `git ls-remote --heads origin` 各 0 命中）；checkout 工作树干净 |

**样本只有 1，所以结论要说到位**：这证明的是"改后的措辞确实进了实际提示词，且这一次没有产生绕过 Channel 的段落"，**不**证明"worker 从此不可能再写回信文件"——能力仍在（它有写文件工具）。要封死只能靠机械防线（回信文件由 `outbox` 行重建）。

**顺带挖出 `mode: local` 的一个真实缺口**：这次工单目录 `work\verify-wording-rule-f03920d4a90d` 被创建但**是空的**（无 `.git`）。原因不是 local 模式坏了，而是 `executor.prepare` 出厂默认是空字符串，而真实 profile 里配的是 `git clone https://github.com/%DSH_SUPERAGENT_GITHUB_REPOSITORY%.git %DSH_SUPERAGENT_DIR%`——**prepare 与 GitHub 仓库变量绑死**。local 模式没有那个变量，于是"在工单分支上提交"这句话在干净安装里没有落点；此前 P7 的写路径证据是靠已删除的本地脚手架仓库 + 自备 prepare 脚本撑起来的。读路径（只读工单）不受影响，本轮就是读路径跑通的。



### 2.7 机械防线：回信文件改为按投递凭据重建（2026-11-06，含活体反证）

§2.6 只证明了"这次没绕"。能力还在，所以补了机械防线：投递管线把手持会话**已发送凭据**交给 Channel（`Store.receipts.delivered(thread)` + settle 时记下的 `sentAt`），inbox Channel 用它**整份重写**回信文件，而不是追加。没有凭据背书的段落，下一次投递即消失。

活体反证（一次性宿主：`link:` checkout + 新 stateDir `a9guard` + `mode: local`）：

| 步骤 | 观测 |
|---|---|
| 投 `guard-projection-check.md`，ack 落地 | 文件 1 块：`f7c1e340…` `acknowledgement · 11:10:39.309Z` |
| **手动种入伪造段落**（`msg:deadbeef…` + 串 `FORGED-BLOCK-9137`） | 文件 2 块，伪造串在 |
| 等真 reply 投递落地 | 文件仍是 2 块：`f7c1e340…`（ack）与 `03c56063…`（reply）；**`deadbeef` 计数 0、`FORGED-BLOCK-9137` 计数 0**，顺序保持 |
| `node scripts/a9-check.js <a9guard> guard-projection-check` | **PASS**：`outbox rows: 2 / markers: 2 / 孤儿 0`，退出码 0 |
| 只读承诺复核 | 本地与远端均无本工单产生的分支 |

**一处必须如实说明的外观差异**：重渲染后 ack 块头从 `.309Z` 变成 `.312Z`，reply 从 `.504Z` 变成 `.506Z`。查库确认原因是 `sentAt` 记在 **settle 时刻**，而块是在 settle 之前渲染的，差 2–3 毫秒；不是时间被改写，是同一事件的两个记录点。

**防线覆盖不到的地方**：它是"下一次投递时清理"，所以**历史文件里已有的孤儿不会被主动抹掉**（`post-move-check.md`、`in-app-mode-a-check.md` 至今仍是红的，这是对的——它们是事故现场，不是待清理的垃圾）。全量 `a9-check` 因此仍会红，判断新工单必须带文件过滤参数。

契约测试两例（`tests/inbox.spec.ts`，全量 1202 passed / 48 skipped）：投影渲染（伪造块被抹、凭据时间戳保留、顺序保持）与凭据查询（只回 `sent` 行、按 rowid 排序、带 `sentAt`、按会话隔离）。

**应用宿主上复验（同日，装进官方应用之后）**：把副本重装到 `116773f6…`（含投影代码），重启应用，投 `guard-in-app-check.md` → ack 落地后手动种入 `msg:f0f0…` + 串 `FORGED-IN-APP-4421` → 真 reply 投递后两者计数均为 **0**，文件只剩 ack 与 reply 两块，末行「应用内防线核验通过」；`node scripts/a9-check.js <stateDir> guard-in-app-check` → **PASS（markers 2 / 孤儿 0 / exit 0）**；worker 报出的 HEAD 为 `116773f`，与本机安装副本一致。

**顺带记一个操作坑**：在插件页用坐标点击时，一次落点偏到了「实验性插件」区域的「智能体团队」开关，把它**误开**了（`bundles` 里多出 `@deepseek-ai/dsh-experimental-agent-team-profile`）。发现后已按备份对照关回，`bundles` 与备份的唯一差异重新只剩 `dsh-superagent`。教训：应用插件页的开关是坐标敏感控件，坐标点击前必须用**同一张**截图核对落点，且改完要拿备份做 diff。


### 2.8 DSH 0.2.2 兼容（2026-11-06，用真包实测）

`@deepseek-ai/dsh@0.2.2-rc.1` 已发布，所以这次不是看别人改了什么，而是装下来自己跑：

| 项 | 事实 |
|---|---|
| 兼容闸门 | 加载器的 `satisfies` 是 `semver.satisfies(runtimeVersion, range, { includePrerelease: true })`（0.2.2 的 `dsh-app-boot/lib/index.js:1094`）。**在这个选项下，原来的 `^0.2.1-alpha.2` 本来就接受 `0.2.2-rc.1`**——"下次预发布会被跳过"的说法是错的，已收回；`engines.dsh` 改成 `>=0.2.1-alpha.2 <0.3.0` 只是把同一个区间写成显式形式 |
| 真正会坏的 | 0.2.2 删掉了 `sessionController.inspect()`，历史改由 `page({ address, maxMessages }, signal)` 返回线格式 `records[].event`；`ctx.webServer.port` 变为可选 |
| 改法 | `transcript()` 优先 `page()`、回退 `inspect()`（一个构建同时服务两个运行时）；`transcriptEntry` 的参数放宽成 `{ type, data }`；`sameOrigin(req, ctx.webServer.port ?? 0)` |
| 契约测试 | `tests/tools.spec.ts` 里新增一例：给夹具装一个只有 `page()` 的 controller，并让 `inspect()` 抛错——读 `ticket/<id>/transcript` 仍须成功 |
| 真机启动 | 用 0.2.2-rc.1 的 CLI 起（独立 stateDir + `mode: local` + overlay）：日志里 `skipping profile bundle` 计数 0；`setup.problem = null`；11 个 health 部件 ready（`github` 停在 `starting`，local 模式不轮询，预期） |
| 端到端 | 同一宿主投只读工单 `dsh222-check.md`：约 100 秒后回信落地，ack + reply 两块（时间戳均带毫秒），末行「0.2.2 兼容核验通过」 |

### 2.9 一条命令安装（tarball 实测）

`pnpm pack:plugin` → `dist/dsh-superagent-0.3.0.tgz`（`sha256 afe295b3…`）+ `.sha256` + `dist/checksums.json`。安装：

```
dsh plugin --profile <name> add "file:<abs>/dist/dsh-superagent-0.3.0.tgz"
```

真机验证：新建一次性 profile → 上面这条命令 → `dependencies` 记为 `file:…tgz`、`bundles` 追加 `dsh-superagent`、`node_modules/dsh-superagent` 含 `LICENSE README.md cordis.patch.yml lib locale package.json prompts skills`、版本 0.3.0、`delivery.md` 是改后措辞；再启动该 profile → `setup.problem = null`、11 部件 ready、无跳过。tarball 内容另做静态断言：`lib/index.js`、`lib/client.js`、`cordis.patch.yml`、`prompts/team/delivery.md`、`skills/dsh-superagent-github/SKILL.md`、`locale/zh.json` 必须都在。

**两个自己踩的坑（写进脚本的注释里）**：`execFileSync('pnpm.cmd', …)` 在 Windows 上直接 `EINVAL`（Node 对 `.cmd` 的 spawn 加固），必须经 shell 调用；`Find-Tool 'tar.exe'` 会先命中 Git 自带的 GNU tar，它把 `C:\…` 当成远程主机（`Cannot connect to C:`），校验脚本里固定用 `%SystemRoot%\System32\tar.exe`（bsdtar）。

### 2.10 历史重建（2026-11-06）

| 项 | 事实 |
|---|---|
| 重建前 | 119 个提交；其中 85 个作者是 `windows-port <windows-port@localhost>`（Windows 层早期历史），根提交是把上游树重新提交成的 `6337fc8` |
| 备份 | `C:\Users\Doro\APP\repository\dsh-superagent-full-20261106-201647.bundle`（`git bundle verify`：`records a complete history`，含全部分支与 tag） |
| 重建后 | **3 个提交**：`66be2cd` 根（bundle：引擎/来源/面板/提示词 + 契约测试 + LICENSE/NOTICE + `.upstream-baseline`）、`0cbf428`（Windows 层与值守脚本）、`a4698c5`（文档） |
| 一致性 | `git diff --summary <旧 main> <新 main>` **输出为空**——树逐字节相同，**含 `scripts/dsh-superagent` 的 `100755` 可执行位**（第一次重建丢了它，重做时用 `git update-index --chmod=+x` 修回） |
| 基线机制 | 旧的 `upstream-base` tag 随历史一起作废；上游基线改记在仓库根 `.upstream-baseline`（一行 SHA：`8c32a9d…`），升级改为"取 diff → 按 `WINDOWS-DELTA` §3 逐处移植" |
| 标签 | 旧 `v0.1.0`/`v0.2.0`/`v0.2.1`/`upstream-base` 本地与远端删除；新打 `v0.3.0` |
| 远端 | `reference`（Check-mj）远端删除；`upstream`（官方）保留为只读 |
| 代价 | 旧提交的 bisect 能力消失（由 bundle 保留）；应用侧安装副本原钉在 `116773f6…`，该 SHA 随之消失，需要按新 commit 重装 |

**为什么这么做**：仓库要作为独立项目维护，而不是带着"某个移植的下家"的历史。NOTICE 里对上游与早期 Windows 层作者的署名保留——那是许可与事实，不属于历史包袱。

### 2.11 0.4.0 装进官方应用：人话策略编辑器的真机验收（2026-11-06）

**判据**：`docs/022` §12 PE-5。路线是用户选的「本地 tarball 装」，不走 push。

| 步 | 事实 |
|---|---|
| 产物 | `pnpm pack:plugin` → `dist\dsh-superagent-0.4.0.tgz`（342,927 B，`sha256 4c41ceb4f669e8ce…`）；解包目录 `dsh-superagent-0.4.0\package`，其 `lib\client.js` 与 `git show HEAD:lib/client.js` 同为 `87d8b7e59c14f889`（前 16 位） |
| 卸载 | 插件页 → 卸载 → 确认框「卸载」。回读：profile `package.json` 的 `dependencies` 与 `dsh.profile.bundles` 均不再含 `dsh-superagent`，`node_modules\dsh-superagent` 目录消失；`cordis.patch.yml` 里 `stateDir` 与 `dsh-superagent-inbox disabled:false` **两条存活**（卸载不清补丁层） |
| **坑（新发现）** | 对话框只收「包名 / GitHub 仓库地址 / **本地目录路径**」，不收 `.tgz`；装完 profile 记的是 **`link:C:/…/package`**。`link:` 依赖 pnpm **不会**安装被链目录的 dependencies，于是首次启用报 `ERR_MODULE_NOT_FOUND: Cannot find package 'proper-lockfile' imported from …\node_modules\dsh-superagent\lib\index.js`，组件页 3 条未激活（`dsh-superagent` 未运行 + github/inbox `pending (waiting for service: orchestrator)`） |
| 处置 | 把 `proper-lockfile@4.1.2`（含 `graceful-fs`/`retry`/`signal-exit`）与 `zod@4.4.3` 从本机 pnpm 虚拟仓复制进 `package\node_modules\`；在解包目录内 `import('proper-lockfile')` 与 `import('zod')` 均解析成功 |
| 重启 | 菜单「应用 → 退出」（**关窗口不算**）→ 进程清零、`superagent.lock` 释放 → 重新起。第一次 `launch_app` 后 25 s 无窗口且无监听端口，进程随后自行消失；从 exe 直接起才把 web 端口打出来（`dsh web: http://127.0.0.1:11694`）。**结论：不要拿 `launch_app` 的返回当"应用起来了"，要读端口** |
| 后端 | `GET /orchestrator/api/state`：12 部件**全 ready**、`setup.problem = null`、`paused false`；概览「运行判读：正常」；组件页 v0.4.0 |
| 目视 | 设置 → 评估 → 在各来源上：GitHub 页三组标题齐（谁可以派活 1 / 哪些消息自动接 0 / 哪些消息只记录 0），固定行「名单里的人点了名 → 自动接」无开关，三个「名单外的人点了名」各给 自动接/只记录/不理会；**本地收件目录页** record 组有两条且**只给 只记录/不理会**（未点名的消息不可能成为明确的请求），计数 1，与默认值 `listedUnaddressed: inferred` 一致；「高级：逐格准入表」默认收起 |
| 交叉回读 | 选「自动接」→ 警告图标当场出现、计数 0→1 → 保存（toast「已保存」）。独立读 `GET settings`：`sources.github.admission = { issues: { unlistedAddressed: "explicit" } }`，`policyVersion` `729567b9… → 6d0347f3…`；展开高级，同一格 `<select>` 显示「明确的请求」。**还原**后 UI 未刷新页面就跟着变回「不理会 / 忽略」、计数回 0——证明表单读的是存储而不是本地草稿 |
| 还原 | `PUT settings/policy`（`admission: {}`）后 `policyVersion` 回到 **`729567b92b613b92de531d6b8dda8718`**，与开工前**逐字符相同**；块 revision 3→4（多一条保存历史，属预期）。规则数组未变 `[[copy,true],[visual,true]]` |
| 坑 2（竞态） | 卸载→重装的间隙里，pnpm 清掉旧 `link:` 依赖时**顺着符号链接删进了目标目录**：`dsh-superagent-0.4.0\package\node_modules`（我手工塞进去的两个依赖）整体消失，而应用此刻仍按旧链接尝试启用，于是报 `Cannot find package 'zod' imported from …\package\lib\poll-BTClQOK4.js`。**教训**：`link:` 的目录不是副本，别把它当可丢弃的临时安装介质；这条错误不是产品缺陷，是我选的路线带来的 |
| 换回原路 | 卸载 → 插件页填 `git+https://github.com/ReSerendipity/dsh-superagent.git#f949ba4a…`（引导写明「填 `dsh plugin add` 之后的部分」，`.tgz` 路径**不被接受**，只收目录）→ 菜单「应用 → 退出」+ 确认框「退出」→ 重开。回读：`dependencies`/`bundles`/`pnpm-lock.yaml` 的 `resolution: {commit: f949ba4a…}` 三处齐；安装副本 `lib/index.js` sha256 前 16 位 `9c8cd0b7dff3d41d` 与 `git show f949ba4:lib/index.js` **相同**；`GET state` 12 部件全 ready、两来源 ready、`setup.problem=null`；面板 DOM 里版本串 `DSH-Superagent v0.4.0` |
| 现场残留 | 改前的 `package.json`/`pnpm-lock.yaml`/`cordis.patch.yml` 备份在 `C:\Users\Doro\.dsh\profiles\_backup_superagent_pre040_20261106-221801\`；解包目录 `dsh-superagent-0.4.0\` 仍在磁盘上（已不被 profile 引用，可删） |
| 未做 | 暗色主题未单独截图（新增样式只用 `var(--dsw-alias-*)` 令牌，无写死颜色）；应用内 `file:` tarball 装法未测——插件页唯一的本地入口是目录 |

**修法（PE-6）**：`tsdown` 用 `deps.alwaysBundle` 把 `zod` 与 `proper-lockfile`（连同 `graceful-fs`/`retry`/`signal-exit`）打进 `lib`，`package.json` 的安装期依赖清空——于是 `link:`/`file:`/git 三条路都不再需要谁来装依赖。代价实测：`lib` 合计 `1,137,581 → 1,418,235 B`（+24.7%），`index.js` 476.43→519.43 kB（gzip 135.85→145.16 kB）。守卫是 `tests/release-invariants.spec.ts` 里那条扫描：外部说明符只允许 `@deepseek-ai/*`、`node:module.builtinModules`（取自 Node 自身，不是手抄表——第一版手抄就漏了 `sqlite`）与仅对 `client.js` 放行的 react 家族，正反控都写成了断言。

**这一节推翻的话**：先前写的"官方应用的插件页走 `link:` 目录，不自带依赖"在 0.3.0 是对的，0.4.0 起作废——依赖已经在产物里；`docs/020`/`README` 的"一条命令安装"从此对命令行 profile 与应用插件页同时成立。


### 2.12 自包含产物与风格预设的应用内复验（2026-11-07，跨零点）

| 项 | 事实 |
|---|---|
| 推送 | `f949ba4..8775d6d`（2 个提交：`a74b0f3` 自包含产物、`8775d6d` 风格预设）。`gh api refs/heads/main` 回读 `8775d6d220f2…`；远端 tag 仍只有 `v0.3.0`（未发 Release，仓库保持 private） |
| PE-6 复验 | `pnpm pack:plugin` → `dist\dsh-superagent-0.4.0.tgz` 405,477 B、`sha256 ae6618624e4d8c0c…`（比 0.3.0 的 342,927 B 大 62 KB，即打进来的两个包）；解到 `repository\pe6-check-8775d6d\package`（**故意不带 node_modules**）。在该目录内 `require.resolve('zod')` 与 `require.resolve('proper-lockfile')` 均 `MODULE_NOT_FOUND`，`import('./lib/index.js')` 报的是 `Cannot find package '@deepseek-ai/schemastery'` —— 也就是说旧故障的两个触发条件都被忠实重建，而产物已不再问它们要东西 |
| 应用内 | 插件页「本地目录」装该目录 → 重启 → `GET /orchestrator/api/state`：**12 部件全 ready**（`inbox` 与 `github` 各自 ready），无 `启用失败` 提示。对照 §2.11：同一条路在 `f949ba4` 上必炸 |
| PS-5 目视 | 面板 设置 → 提示词 → 编辑：「风格预设」条在段落导航之上，三枚按钮（极简中文/详细带证据/只报结果）+ 说明气泡；点「极简中文」→ 保存条出现「未保存 · 基于版本 5 · 3 处修改」、右侧转「当前预设 极简中文」、正文里能看到底线句（`结果回到原会话交付…` / `建 PR 不等于已修好…` / `默认沉默…` / `GitHub 上发的每条消息…这是自动智能体发的，不是人。`）；重启后面板读回「当前：自己写的」，三段仍是本机自己的英文文本 |
| **事故** | 目视后要点「放弃修改」，坐标 `(1114,740)` 实际命中的是「保存」→ 预设落了盘（`revision 6`）。立即用开工前抓的快照 `PUT prompts`（`baseRevision` 取当时的 6）还原，回读 `revision 7` 且 `config` 与快照 **JSON 逐字节相同**（三段长度 10241/3180/5080、`skills` 只有 `orchestration-discipline`、`overrides` 空）。净副作用：提示词历史多两条记录，正文无损。**教训**：这个面板的保存/放弃两个按钮在同一行且间距小，坐标读高一个档位就会点错——后续要么用元素索引，要么先滚动定位再取索引，不许凭肉眼坐标点破坏性按钮 |
| 终态 | desktop profile = `git+https://github.com/ReSerendipity/dsh-superagent.git#8775d6d220f21255d0c8b0de678ef5b362f9cd37`，`bundles` 含插件，安装副本是真实目录（`lib/index.js` sha256 前缀 `a0cd9702fad457d9` 与 `git show 8775d6d:lib/index.js` 相同）；`GET prompts` 带 `presets: brief,evidence,result`；`setup.problem=null`、`paused=false` |
| 现场残留 | 两个测试用目录仍在 `C:\Users\Doro\APP\repository\`：`dsh-superagent-0.4.0\`（§2.11 那次，profile 已不引用）与 `pe6-check-8775d6d\`（本轮，profile 已不引用）。用户未授权删除，保留待处置。§2.11 的三文件备份仍在 `.dsh\profiles\_backup_superagent_pre040_20261106-221801\` |

**这一节能说的**：自包含产物让"本地目录"这条路与 git 路等价了，且是在应用里、在重建的坏条件下验出来的。
**这一节不能说的**：不能说"预设的保存-重进在应用里验过"——那一腿故意没在你的部署上做（会覆盖你改过的人格文），它由 jsdom 的 PS-4 证明；也不能把误点保存说成"未影响部署"，它落了盘、只是被逐字节还原了。

### 2.13 首跑卡的真机验收与 vfix 残留清理（2026-11-07）

| 项 | 事实 |
|---|---|
| 提交 | `25a3d9b feat(panel): guide the first open with three steps, as a card`（12 个文件；`1219 passed / 48 skipped`）。它**尚未推送**，所以真机验收走的是刚修好的**本地目录**路：`pnpm pack:plugin` → `dist\dsh-superagent-0.4.0.tgz`（sha256 `ce0d732f9f2fc9c6…`）解到 `repository\fr6-check-25a3d9b\package`（无 `node_modules`） |
| 装入 | 插件页卸载 `git+…#8775d6d` → 「本地目录」填上面这个路径 → 立即启用。**组件在进程内直接 5 运行中 / 1 已停用**，不再像 §2.11 那样非重启不可——PE-6 的附带效果 |
| 目视 | 概览顶部三步卡渲染；第一步显示"已有来源在收：GitHub 仓库或本地收件目录"（与 `health.github=ready`、`health.inbox=ready` 一致，不是拿配置非空冒充）；点「跳到派单框」后 `focused_element` = `编辑 一句话标题，例如：把登录页的主按钮改成蓝色`，页面同时滚到派单区；卡片不是弹窗，下方「这个面板是什么」「派一张工单」照常可达 |
| 持久 | 点「不再显示」→ 卡片立即消失；菜单「应用 → 退出」→ 重新起 → 卡片**不再出现**（Electron 的 localStorage 跨重启存活）。反面「稍后再看」的语义由 jsdom 测试守着（FR-3），本轮没在真机上重复点 |
| 现场 | profile 现在钉的是 `link:C:\Users\Doro\APP\repository\fr6-check-25a3d9b\package`——**这是我建的临时目录，是当前运行的依赖**。要么授权推 `25a3d9b` 后换回 `git+…#25a3d9b…`，要么退回 `git+…#8775d6d…`（少一个首跑卡）。目录本身先留着，等这个决定落地再删 |
| vfix 清理 | `storages\workspace.json` 里 11 个工作区中**恰好只有 1 个**路径不存在：`bc282919-91ec-4fce-8af9-56d9bf03ddf5` = `C:\Users\Doro\.dsh\state\vfix`（MISSING）。做法：备份 `workspace.json.bak-vfix-2026-11-07T10-43-12`（改前 sha256 前缀 `86932394644d4025`）→ 确认应用已退出（0 进程、`superagent.lock` 不存在）→ 同时删 `tables.workspaces` 条目与 `global.workspaceIds` 里的该 id → 原子写回（临时文件 + rename，保留 2 空格缩进与结尾换行）。**回读**：11→10 两处一致，差集恰为 `{bc282919…}`，无新增，`unit/global.defaultWorkspaceId/initialized/archivedSessionIds/pinnedSessionIds` 未变，剩余 10 个路径全部 EXISTS；改后 sha256 前缀 `b88b4e28e3b5332b`，重启应用后**未被回写**（仍是这个值）。目视：侧栏工作区列表已无 `vfix`（10 个工作区 + 默认工作区 + 未分组 = 12 行） |
| 并发 | 本机另有 agent 在同一 checkout 上工作：`c731f49 feat(desktop): 启动前探测钉住的端口…`（00:59:36，只碰 `windows-app/` 与 `docs/015`）由**它**提交并推送，我的 `da1b868` 是作为它的祖先一起上去的——那一推不是我做的。本轮全程只 stage 自己的文件，`git status --porcelain -- <我的路径>` 为空可证；在它落库后我重取过一次基线（1217 全绿 + 它的 `node --test` 6/6） |

**这一节不能说的**：不能说"首跑卡在真机上全流程验过"——「稍后再看」的真机语义没重复点，它只有 FR-3 的 jsdom 证据；也不能把当前 `link:` 现场说成正常交付形态，它是我为了验收临时造的。

### 2.14 收口：术语表入口的真机验收与最终 pin（2026-11-07）

| 项 | 事实 |
|---|---|
| 推送 | `03fcb1d..fca9f07`（1 个提交：术语表入口 + FR-5 真实测）。`gh api refs/heads/main` 回读 `fca9f075055273f17a9a41a0f0f494194f0d49fc`；远端 tag 仍只有 `v0.3.0` |
| 最终 pin | desktop profile = `git+https://github.com/ReSerendipity/dsh-superagent.git#fca9f075055273f17a9a41a0f0f494194f0d49fc`，`bundles` 含插件，安装副本是**真实目录**；`lib/client.js` sha256 前缀 `059e5a42e4f0247b` 与 `git show fca9f07:lib/client.js` 相同（`lib/index.js` 仍是 `a0cd9702fad457d9`，本轮只改了 client 侧） |
| 目视 | 重启后 header 读作 `DSH-Superagent (?) 术语表`——带字入口在标题旁；点它弹出双语对照表（中文/English/含义 三列，角色/来源/触发/…分组行），点「关闭」后 `对话框 术语表` 不再存在；同一次重启后首跑卡**仍不出现**（§2.13 的「不再显示」标记跨重装存活） |
| 后端 | `GET /orchestrator/api/state`：12 部件全 ready、`setup.problem=null` |
| 现场 | `repository\` 下已无本轮任何临时目录（`dsh-superagent-0.4.0`、`pe6-check-8775d6d`、`fr6-check-25a3d9b` 均已删）；只剩 checkout 与历史 bundle。`storages\workspace.json` 保持 §2.13 清理后的 10 个工作区 |
| 测试 | `1221 passed / 48 skipped`（72 文件 + 1 跳过）；`pnpm typecheck` 绿 |

**这一节不能说的**：不能说"发布完成"——仓库仍 private、未发 Release、未打新 tag；`release:check` 的两项在线检查要等转公开并发 Release 才会绿（`docs/020`）。

### 2.15 pin 升到 0426b6e、FR-5 真 Electron 复测与 schema 分发缺口（2026-11-07）

| 项 | 事实 |
|---|---|
| 换 pin | desktop profile 的 `dsh-superagent` 依赖由 `…#fca9f07…` 改为 `git+https://github.com/ReSerendipity/dsh-superagent.git#0426b6e4cb448aa15f6da7d6303730482debe8d3`（`gh api refs/heads/main` 先确认远端 main 即此提交）。**路径与插件页不同**：官方应用插件页是唯一 CLI 入口（命令行 add 会被拒），但本轮 GUI 自动化在后台窗口里点击全部被吞（详见 GOTCHAS），因此改走手动路——直接改 profile `package.json` + `pnpm install`，这正是 `WINDOWS-SETUP.md` §3「回滚」认许的文件级操作；落盘形态逐项核对与插件页安装完全一致（`dependencies`/`dsh.profile.bundles`/`pnpm-lock.yaml` 的 `resolution: {commit: 0426b6e…}` 三处齐，`node_modules\dsh-superagent` 是自包含真实目录） |
| 复验（副本） | 安装副本 `lib/client.js` sha256 `c15c53f932856218…` 与 `git show 0426b6e:lib/client.js` **相同** |
| 复验（应用） | 应用经原生菜单「应用 → 退出」干净退出（全部进程消失、后端一并退出），重启后侧栏 DSH-Superagent 面板照常：运行判读「正常（对应 CLI 退出码 0）」、七个页签齐、header 仍读 `DSH-Superagent (?) 术语表`（GL-3 判据在新 pin 上不回退）、首跑卡仍不出现 |
| 5b9f2d2 | `tests/config-schema.spec.ts` 4/4 绿（含负控）；`node --experimental-transform-types scripts/export-settings-schema.ts` 现场重生成与仓内文件逐字节一致。**缺口**：插件 `package.json` 的 `files` 白名单是 `['lib','cordis.patch.yml','locale/*.json','README.md','prompts','skills']`，**不含 `schema/`**——git 安装的副本里没有 `schema/declarative-settings.schema.json`，docs/009 §10 的 `"$schema": "./schema/…"` 相对写法只在 checkout 里可用，纯应用安装用户只剩 `file:///` 绝对路径或 `$id`（后者是 github.com 页面 URL，编辑器取不到裸 JSON）。属 feat 负责人的一行打包修正（`files` 加 `schema`），本轮不代改 |
| 声明式配置实测 | 顺手把声明式配置在**全新后端**上端到端跑通：一次性 profile（独立 stateDir，避开与 desktop 的锁）`configPath` 指向声明式 JSON（含 `$schema` 行——`$` 键校验前剥离，服务照常启动），`sources.github`（repository + cli）、`policy.sources.github.allowed` 三个块生效，`setup.problem` 从 `agentCliSignedOut`/未配置走到 **null**，来源页 GitHub 与本地收件目录双「运行中」。中途两次实测口径：cli 指向 `.cmd` 包装器时 Node 直接 spawn 报 `EINVAL`（源码 spawn 不带 shell），换成裸 `gh.exe` + 后端进程环境注入 `GH_CONFIG_DIR` 后 ready |
| FR-5 真 Electron | 此前只有 jsdom 层（§14 FR-5）。本轮以 **Electron 44.7.0 真渲染器**复测（与两套外壳同大版本）：加载真实后端服务的面板，**shell 启动后、面板挂载前**把 `window.localStorage` 换成抛 `SecurityError` 的 getter（判据原文「换掉再渲染」），再以真实点击打开侧栏 DSH-Superagent 入口。结果：`.dt-onboard` 卡片 **0** 张、`[role="dialog"]` **0**、派单输入框在、`.dt-verdict` 含「运行判读」、**读取计数 12 > 0**（反空过）。对照跑（storage 正常、清掉标记）卡片正常渲染 1 张——证明不是空过。判据 FR-5 至此有 jsdom + 真 Electron 两层证据 |
| 测试 | 全量 `1229 passed / 1 failed / 48 skipped`——唯一失败是 `service-script-windows.spec.ts` 的 stop 记录用例，**单跑该文件 4/4 绿**（全套并发时的抖动，见 GOTCHAS）；`tests/config-schema.spec.ts` 4/4 绿 |
| 图证 | README 两张展示图（`docs/assets/readme-*-20261107.png`）的来源清单：启动方式 = 一次性 CLI profile `dsh --profile fr5-check`（声明式 JSON 驱动，独立 stateDir，插件为本 checkout `link:` 装入，代码即 `0426b6e`）；端口 `127.0.0.1:3082`；无模型/权重加载（面板 UI 不依赖）；截图工具 = Electron 44.7.0 `webContents.capturePage`（本地 harness，视口 1440×1000，裁剪到面板自身 `.dt-page` 区域，无桌面/任务栏/用户名入画）；引导完成后再截（首跑卡在 harness 自身存储里已「不再显示」，画面为引导后的空态） |
| 现场 | 一次性 profile `fr5-check`（profile 目录 + stateDir + 声明式 JSON + gh-config 副本）与临时 harness `local/fr5-electron/`（gitignore 容器）收尾时清理；desktop profile 的 pin 与安装副本保留为本轮终态 |

**这一节不能说的**：不能说"FR-5 在官方应用内验过"——真 Electron 复测的宿主是一次性 CLI profile 的真后端 + 独立 Electron 渲染器，不是官方应用窗口本身；也不能说"schema 缺口已修"——它只是被记录，`files` 白名单没动（feat 归属他人）。插件页换 pin 的 UI 路径本轮没有走通，pin 是文件级改的。

## 3. 补上游未做的机制（默认关闭）

| 声称的能力 | 代码 | 证据 |
|---|---|---|
| Watchdog 跨 tick 差分、停滞识别、静默、常驻指令 | `src/app/watchdog.ts`、`src/app/runtime.ts` | 单测：`tests/watchdog.spec.ts`（5）；实测：1 分钟间隔下启动期 2 次投递后静默；563 分钟未推进的旧工单被标 `STALLED` |
| Router 分片：Thread 稳定分配、按需创建、健康可见 | `src/app/shards.ts`、`src/app/sessions.ts`、`src/app/runtime.ts`、`src/app/assessment.ts` | 单测：`tests/shards.spec.ts`（4）；实测：`routerShards: 2` 时另一账号的真实事件只落在 `-shard-1`（该会话出现 88 次候选内容，主 Router 0 次） |
| 控制回路/分片可在面板设置 | `src/client/execution.tsx`、`src/policy.ts` | 单测：`tests/panel-settings.spec.tsx`；实测：`GET /settings` 的 executor 块含四个键 |
| 存算分离的接缝（只留接口） | `src/app/state-store.ts`、`src/app/source-context.ts` | 单测：`tests/state-store.spec.ts`（3） |

## 3.1 最外层无人值守（进程级监督，Windows 原生；可选，仅 CLI 无人值守路径）

> 上游 `docs/006` 与本手册 §8.6 只写了"建议在你自己的 profile 里每小时巡检一次"，并把"不注册 Windows 服务、注销/重启后不会自动恢复"列为已知缺口。这一层把那句话变成能装、能跑、能自己死的东西。
>
> **适用范围**：这是可选项，只服务 CLI 无人值守路径（`profile superagent`、端口 3082）。官方应用内插件路径不需要它——宿主由应用自己启停；两条路共用 `stateDir` 时插件锁只允许一个实例，应用持锁期间 guard 起的后端无法激活插件，且它的 `status` 监督不到应用的后端。

| 声称的能力 | 代码 | 证据 |
|---|---|---|
| 单次 tick 遵守上游四态退出码契约（0 销案 / 1 自愈 / 2·3 只告警不乱重启） | `scripts\dsh-superagent-watchdog.ps1` | 实测：`exit 2` 时 `evals` 部件报错只落一条去重告警、未尝试重启；`exit 0` 写 `ok` 并复位计数 |
| 重启失败计数有上限，到顶就停手并升级给人，绝不 `taskkill` | 同上（`MaxFailedRestarts`，默认 3） | 实测：`last-state.json` 的 `failedRestarts` 只在真实失败时 +1；恢复后归零 |
| 启动期瞬态不算一次失败重启 | 同上（非零重启后 45 秒宽限再探） | 实测：修复前杀后端会留下一条 `restart-failed-1` 且 `health: null`；修复后同场景直接 `restart recovered` → `RESOLVED` |
| 告警按签名去重，不刷屏；恢复时补一条 RESOLVED | 同上（`Raise`/`Resolve-Alert` + `alerts.log`） | 实测：`alerts.log` 同一 `signature` 只出现一次 `ALERT`，恢复时成对出现 `RESOLVED` |
| 启动即拉起后端，之后每 15 分钟一次 tick（仅 CLI 路径） | `scripts\dsh-superagent-guard.ps1` | 实测（2026-11-05 11:29，**手工启动**）：`watchdog.log` 依次出现 `GUARD loop started pid=12284 interval=15m` → 一个 tick `ok` → 进入 900 秒休眠；`loop.pid` 内容与进程 pid 一致。**「注销→重登后自动拉起」未实测**，属可选验收，见本手册 §12.2 |
| 单实例：第二个启动者不并存 | 同上（`loop.pid` + `Get-Process` 存活判定） | 实测：已有循环在跑时再启动 guard，打印 `guard already running (pid 12284)` 并**退出 0**，`loop.pid` 未被覆盖；进程消失后启动者可正常接管（pid 死了就重写） |
| 人为 `stop` 不被复活；`disabled` 标记能停掉循环 | 同上（`--respect-stop` + `disabled` marker） | 契约：`scripts/dsh-superagent` 在 `--respect-stop` 且动作是 start/restart 时先查 `manually-stopped` 标记，命中就打印 `Intentional stop is active; automatic recovery skipped.` 并**在 stop 之前返回 0**；实测（2026-11-05 11:3x）：手工放标记 → `--respect-stop restart` 走上述分支、后端 3082 与同一 PID 全程未动、撤标记；`disabled` 标记存在时启动 guard → `watchdog.log` 记 `GUARD disabled marker found; loop exits`、当场退出并自删 `loop.pid` |
| 双击安装、免管理员、不进注册表机器项 | `scripts\install-guard-startup.cmd` | 实测：脚本自身对缺失的 guard/pwsh 会报错并 `pause`；产物是 Startup 文件夹里一个隐藏窗口 VBS。**开机自启需操作员本人双击一次**（自动化上下文对 Startup 与计划任务均被写保护拒绝） |

状态目录：`%APPDATA%\Superagent\watchdog\`（`last-state.json`、`alerts.log`、`watchdog.log`，日志超过 1 MiB 自动截尾）。

这套值守是**可选项**，只对 CLI 无人值守路径有意义；应用内路径下应用自己启停宿主，guard 既监督不到应用的后端，也会与同一 `stateDir` 的插件锁互斥。

## 3.2 编排纪律注入（面板提示词，非仓库代码）

| 声称的能力 | 落点 | 证据 |
|---|---|---|
| 纪律段落写入团队三节 | 面板 live 提示词 `current.config`，`source=panel` | 实测：`GET /orchestrator/api/prompts` 返回 `revision` 递增、三段长度可测；communication 10241 / scope 2997→**3180** / delivery 4680→5080 字符 |
| 证据必须落在交付消息内（M2 后新增） | 同上，`revision 4` | 实测：PUT 带 `baseRevision=3` 乐观锁 → `{"revision":4,"effect":"next-request","context_delivery":"injected"}`；回读确认新句存在、communication 与 scope 逐字节未变、`skills` 仍含 `orchestration-discipline` |
| 默认值真的随安装落地 | `prompts/team/*.md` → 后端 `defaults` | **实测（2026-11-06，桌面应用拉起的后端）**：`GET /orchestrator/api/prompts` 的 `defaults` 三节各自含 `VERIFICATION-DISCIPLINE-V1`，长度 communication 10 093 / scope 2 738 / delivery 5 182 |
| 默认值是否**生效**于本机实际提示词 | 同上，`current` vs `defaults` | **未生效（2026-11-06 实测）**：同一响应的 `current`（`revision 5`、`source: panel`、`savedAt 2026-11-06T02:46:04Z`）三节含旧标记 `DORO-DISCIPLINE-V1`、**不含** `VERIFICATION-DISCIPLINE-V1`（10 241 / 3 180 / 5 082）。面板覆盖层早于默认值改动，先存的那一份一直赢。所以"缺口已闭合"只对**新装 profile** 成立。复跑判据：比对 `current.config.<节>` 与 `defaults.<节>` 的标记名 |
| 本机覆盖层已重存为默认值（2026-11-07 收口） | `orchestrator.sqlite` 的 `prompt-version:8` / `prompt-revision` | **已生效**：把三节正文替换为 `prompts/team/*.md` 当前内容（`source: panel`、`previousRevision 7`、`savedAt 2026-11-07T06:01:34.208Z`），`skills.orchestration-discipline` 原样保留；回读 `current.config` 三节标记全部变为 `VERIFICATION-DISCIPLINE-V1`（10 101 / 2 743 / 5 309），`DORO-DISCIPLINE-V1` 在整份记录里已不存在。改前有库备份 |

> ✅ **耐久性缺口已闭合（2026-11-06）**：通用纪律已写入仓库默认值 `prompts/team/{communication,scope,delivery}.md`，全新安装也会带上它；代价是每轮请求两侧各多 1,572 字符，`model-surface` 的预算因此从 59,000/40,500 提到 61,000/42,500（实测基线余量只有 449/159，不提高就塞不下任何规则）。
>
> ✅ **本机这台也走到了（2026-11-07）**：`prompt-version:8` 已把三节重存为默认值，`current` 与 `defaults` 的标记名一致。判断"某台安装有没有纪律"仍要看**它自己**的 `current.config`——仓库默认值与磁盘上的 `prompts/team/*.md` 都不能替代这一步。

>
> **未随默认值发布的只有一条**：原纪律里"先读 `docs/agent-contract.md`"——该文件在本仓与被监听仓**都不存在**，作为出厂默认会把每一套安装的 agent 派去读一个读不到的东西。本机 profile 里那句已改为条件式查找（提示词 revision 5）。

## 4. 设计一致性（官方文章的对照）

| 条目 | 证据 |
|---|---|
| 双层架构（Router 不干活，Worker 执行） | 代码：`src/app/sessions.ts` 的 `MASTER_TOOLS`；文档：`docs/011` |
| 全双工命令侧（5 秒转后台） | 契约：`tests/bundle-patch.spec.ts` 断言两个 preset 的预算都是 5000ms |
| 链式召回（对象卡片内联下一跳 id + 读取路径） | 单测：`tests/chain-of-recall.spec.ts`；提示词：`prompts/shared.md` |
| 一边界一实例（§8.3） | 代码：`src/app/setup.ts` 拒绝多来源；文档：`docs/015`、`docs/016` |

## 5. 发布不变量（由测试锁定）

| 不变量 | 测试 |
|---|---|
| 官方归属在 README/NOTICE/LICENSE/locale/package 元数据中始终可见 | `tests/release-invariants.spec.ts` |
| 仓库不含本机路径、真实用户名、旧 checkout 名 | `tests/portability.spec.ts` |
| 文档编号连续、只链更早编号、本地链接可解析 | `tests/docs.spec.ts` |
| 模块表/测试表与真实文件一致 | `tests/docs.spec.ts` |
| 代码里没有凭证形态的字符串 | `tests/release-invariants.spec.ts` |
| 发布彩排一条命令可跑 | `scripts/release-check.ps1`（`pnpm release:check`） |

## 6. 已知限制（不要宣传成已实现）

| 限制 | 说明 |
|---|---|
| **Mode A（默认模式）仍然需要 GitHub 配置** | 默认 `mode: github` 下 setup 无条件解析部署：`setup.ts` 里 `resolveDeployment(...)` 不受来源开关影响，`writeDeployment` 要用真实 `gh.exe` 写凭据助手。要纯本地跑，显式设 `mode: local`（见下一行的实测）。这不是缺陷，是两种部署形态的显式选择：`github` 交付 PR，`local` 交付本地提交。 |
| `dsh plugin add` 单独使用装不出可用 profile | 该命令新建的 profile 其 `dsh.profile.bundles` 只有 `@deepseek-ai/dsh-base` + `dsh-superagent`，**缺 `@deepseek-ai/dsh-web-app`**。而 `webServer / sessionController / workspaceRegistry` 三个服务由 web-app 提供，于是插件永远停在 `pending (waiting for services…)`，端口不监听。能跑起来的 profile 是靠 `dsh superagent --from-default-profile web` 建的，那一步才会带上 web-app bundle。 |
| **`mode: local` 的首跑有两个静默门槛** | ① 新建 profile 的 `policy.sources` 是空的，收件目录投进去的文件会被判 `ignore / not_a_member` 并**直接归档，不写任何回信**——看起来像丢单。必须先写入 `allowed: [{id: local}]`。② 见下一行的 bundle 缺失。两条都是干净安装实测撞到的。 |
| 强杀进程留下的锁要手工清 | 单实例锁位于 `<stateDir>.lock`（**state 目录的同级，不在目录内**）。`Stop-Process -Force` 之后锁不会被释放，下一次启动直接 `Error: Lock file is already being held`，且此时 web 进程照常监听、只有插件死掉——从端口和 HTTP 404 看不出原因，必须读启动日志。 |
| 存算分离（文章 §5） | 只留了接口接缝，没有远端状态后端；进程停了就不工作。最外层现在有本仓库自带的值守循环（§3.1），但它仍是**操作员会话内**的启动项：注销即停，开机后要等一次登录才复活 |
| 开机自启 | 安装器只生成 Startup 文件夹里的启动项，**不做机器级引导**；未双击安装（或启动项被删）时，重启后仍需人工 `start` 或登录一次 |
| 异步子任务（§4.1 右半边） | 由 DeepSeek Harness 自带的 `subagent` 提供；本适配版**不重复实现**，早期实现已按 `docs/017` 的规则删除 |
| 平台 | 只在 Windows 11 x64 上构建与验证 |
| **桌面外壳已移除** | 2026-11-07 从仓库删除（见 §2.5），桌面版不再有发布物；发布物只有插件 tarball（`docs/020`）。原「`v0.2.1` 没有 zip 资产 / `install.ps1` 无校验和」的限制随之作废，不再适用 |
| 自包含 `tools\`（历史） | 原能力随 `windows-app/` 删除，不再存在；当前直接用 PATH 上的 git/gh |
| 新实例 | 首次需要自己的智能体账号登录（或手工复制旧实例的 `gh-config` 复用同账号凭据） |

## 7. 自己复验（命令）

```powershell
pnpm typecheck && pnpm build && pnpm vitest run   # 全部单测与契约
pnpm release:check                                # 发布彩排（含资产校验）
node lib\instances-view.js --instances-status [--json] --install-root <dir>   # 跨实例只读总览
# A-9 交付记录对账（只读；孤儿标记即退出码 1）：
node scripts\a9-check.js                     # 默认对 %USERPROFILE%\.dsh\state\superagent
node scripts\a9-check.js <别的 stateDir>
# 桌面应用复验步骤已随外壳移除（2026-11-07）；§2.1 的原始日志仍在 %APPDATA%\Superagent\app.log，但无法复跑
# Mode A：写一个只读任务 .md 丢进 <stateDir>\inbox，一分钟内读 <stateDir>\inbox\done\<file>.reply.md
#   判据：acknowledgement 与 reply 两段都在、每项非空输出、工作树分支是 agent/<工单短名>
#   健康面：curl -H "x-orchestrator-request: 1" http://127.0.0.1:<port>/orchestrator/api/state → health.inbox
# 最外层值守：手动跑一次 tick，看 %APPDATA%\Superagent\watchdog\watchdog.log 是否写 ok
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\dsh-superagent-watchdog.ps1
# 干净安装的三条限制怎么复现（全程用独立 profile，不碰 superagent）：
#   dsh plugin --profile verifygit add "git+https://github.com/ReSerendipity/dsh-superagent.git#main"
#   node %APPDATA%\npm\node_modules\@deepseek-ai\dsh\lib\bin.js --profile verifygit --no-open
#   → 端口不监听、5 条 pending：因为新建 profile 的 bundles 缺 @deepseek-ai/dsh-web-app
#   补进 bundles 后重启 → API 200，setup.problem = github/repositoryUnset
#   再把 dsh-superagent-github 设 disabled: true 重启 → 健康项 10→9，setup.problem 仍是 repositoryUnset
#   收尾：杀掉该 profile 的 node 进程后，需手工删 <stateDir 同级>\verifygit.lock，否则下次启动报锁占用
# 桌面端：启动应用 → 面板「介绍」→ 设置 → 执行 → 控制回路与分片
# 后端自愈：启动后杀掉 node 后端进程，等待 ~12 秒看失败页是否出现「重新启动后端」
```

### 6.1 `mode: local` 端到端实测（2026-11-05，干净安装）

> 命题：**完全不配 GitHub（无仓库、无 gh 账号、GitHub 来源关闭）也能建单并交付**。

| 环节 | 事实 |
|---|---|
| 安装 | `dsh plugin --profile verifylocal add "git+https://github.com/ReSerendipity/dsh-superagent.git#main"`，profile 自动初始化；随后手工补 `@deepseek-ai/dsh-web-app` 到 bundles（见 §6） |
| 配置 | `cordis.patch.yml` 里 `mode: local`、`dsh-superagent-github: disabled: true`、inbox 启用；**没有仓库名、没有 CLI、没有登录** |
| setup | `GET /orchestrator/api/state` → `setup.problem = null`，`accounts = {repository: "", agent: "", feishu: null}`，**11 项健康全 ready**（无 github 项） |
| 首次投放 | 被判 `ignore / reason.code = not_a_member`，文件照常归档、**无回信**——policy 白名单为空（见 §6） |
| 写入白名单后投放 | decision `accept / explicitRouted` → ticket `429a7ca85c57e0d444c90f1e14038beb` → 确认回执 `14:11:19Z` → 交付回信 `14:18:43Z`（约 7.5 分钟） |
| 交付内容 | 回信如实报「未证」并指出原因，未编造通过 |
| **判据本身的教训** | 我在工单里要求 worker 用 shell `echo %DSH_SUPERAGENT_DELIVERY%`。**这个变量只注入 prepare 进程与提示词的 `runtime/environment` 段，不进工具子进程的 shell**，所以取不到值并不是缺陷；worker 从提示词里读到了 `local` 并据此回答。写验收判据不能假设 shell 能看见提示词变量。 |

### 6.2 `mode: local` 的写交付与证据落点（2026-11-06 实跑）

> **2026-11-07 补**：本节当时的试验仓由操作员脚本 `prepare` 提供。干净安装下 `prepare` 为空的缺口已由内置本地工作区关闭（`src/executor/local-workspace.ts`），证据与边界见 §3 第 13 条；本节记录保留原样，用于说明「有 prepare 时」的写交付形态。

| 环节 | 事实 |
|---|---|
| 试验仓 | `~/src/local-playground`，`git init` 后**从未添加远端**（`git remote -v` 输出 0 行）——"不推送"由构造保证，而非靠纪律。**该仓与配套 `~/bin/prepare-local.cmd` 已于 2026-11-06 作为测试脚手架删除**；复跑 P7 只需两行：`mkdir ~/src/local-playground && cd $_ && git init -b main && git add README.md && git -c user.name=x -c user.email=x@y commit -m seed`（不要加 remote），再把 prepare 指回它 |
| prepare | 本地脚本 `git worktree add -b agent/<工单名> <DSH_SUPERAGENT_DIR> main`，全程不联网 |
| 配置 | 全新 profile：`mode: local`、GitHub 来源 disabled、inbox enabled、`setup.accounts = {"repository":"","agent":""}`、`setup.problem = null` |
| 提交 | `91d1ff7 docs: verify local-mode delivery for ticket verify-local-commit-369c57988df6` |
| 改动范围 | `git diff --name-only main...HEAD` **恰好只有** `NOTES.md` |
| DCO | `Signed-off-by: dsh-superagent <superagent@localhost>` —— 本地占位身份可用 |
| 边界 | 未 push、未开 PR、未调用 `gh`、`main` 未动、工作区 `git status --porcelain` 为空 |
| 交付文案 | 回信给出待合并分支与人工合并命令，并声明"智能体不合并" |

### 6.3 P6-6「证据必须落在回信里」——已证

| 投次 | profile | 提示词状态 | 结果 |
|---|---|---|---|
| 第一投 | `verifylocal`（全新安装） | **仓库默认值，不含纪律段落** | 回信只写"5 项逐条相符"，**没有贴命令与输出**——纪律根本不在，不是被违反 |
| 第二投 | `superagent`（live revision 4） | 含"证据必须落在交付消息内" | 回信逐项写 `git branch --show-current` → `agent/evidence-p6-check-1332ab75d43f` 等；末行 `未证`（诚实：第 4 项当时确实取不到） |
| 第三投 | `superagent`（重启后） | 同上，且宿主已加载重建后的 `lib/` | 四项齐，第 4 项抄出环境行原文 `- DSH_SUPERAGENT_DELIVERY = "github": …`；末行 **`P6-6 验证通过`**，并自述"由上一投的未证转为已证" |

> **这一组同时把"纪律不耐久"从推测变成实证**：同一份工单，在带纪律的 profile 上逐项贴证据，在全新安装的 profile 上只给结论。全新安装拿到的是仓库默认提示词，里面没有这些规则，也没有任何测试会因此变红。

## 8. 2026-11-07 交接复核（基线 + 三处文档收口）

| 项 | 实测输出 |
|---|---|
| 基线 | `git status -sb` = `## main...origin/main`（无领先/落后、无未跟踪）；HEAD `57e6f97`；`git log -3` 顶部为 `docs(evidence): pin 0426b6e verified in the app…` |
| 类型检查 | `node node_modules\typescript\bin\tsc --noEmit` 退出 0 |
| 单测 | `node node_modules\vitest\vitest.mjs run`：**74 passed / 1 skipped（75 文件）**，**1230 passed / 48 skipped（1278 用例）**，退出 0 |
| 发布彩排（`pnpm release:check`） | **11 passed / 3 failed**（清单预期 10 passed / 3 failed）。三条红：① plugin tarball 校验和项报 `Get-FileHash` 不可用（经 `pnpm` 拉起 Windows PowerShell 时出现，直接 `powershell -File scripts\release-check.ps1 -SkipTests` 复跑该项 **PASS**，属调用环境差异而非代码缺陷）；② `release v0.4.0` 无 `dsh-superagent-*.tgz` 资产；③ 无 digest 可比。**版本已是 0.4.0，不是清单里的 0.2.1**；`gh api repos/…/releases/tags/v0.4.0` 返回 404，即该 tag 尚无 Release |
| 实例列表（历史） | 当时 `windows-app\instances.ps1 -Action list` → `No instances in C:\Users\Doro\AppData\Local\Programs\Superagent\config\instances.json`；外壳移除后该命令不可执行，当前等价命令是 `node lib\instances-view.js --instances-status --json --install-root <dir>` |
| prompts API 复核 | 真实 stateDir 被 `superagent.lock` 占用（起后端即 `Lock file is already being held`，与 §6 已登记的限制一致），故以 `~\.dsh\state\superagent\orchestrator.sqlite{,-wal,-shm}` 的字节级副本 + 临时 `stateDir` overlay 起只读后端。`GET /orchestrator/api/prompts`（`x-orchestrator-request: 1`）→ 200：`current` = `revision 8` / `source: panel` / `savedAt 2026-11-07T06:01:34.208Z` / `previousRevision 7`；三节默认值与 current **都含 `VERIFICATION-DISCIPLINE-V1`、都不含 `DORO-DISCIPLINE-V1`**；`current` 字数 10 101 / 2 743 / 5 309，`defaults` 10 093 / 2 738 / 5 305，差异仅换行风格（覆盖层空行分段、默认值空格连接）；`skills` 仅 `orchestration-discipline`，`overrides` 为空，scope 段不含 `docs/agent-contract` |
| 现场残留 | 纳入现场的两个进程已分清：①`Superagent.exe --manage` 孤儿 pid 24684（父进程 37308 已退出）按业主 A 方案先取证后终止，见下一行；②`state\superagent.lock` 不是它的残留——持有者是安装版 `DeepSeek Harness.exe` pid 25580（监听 `127.0.0.1:8397`），合法占用，未清理。终止 pid 24684 后确认无新增监听、锁仍由 25580 持有 |
| 推送 | `git fetch origin` 后 `git status -sb` = `main...origin/main [ahead 2]`，`git rev-list --left-right --count origin/main...main` = `0	2`（远端未前进，无需 rebase）；`git push origin main` 输出 `57e6f97..d9abb1a main -> main`；推送后 `status -sb` 回到 `## main...origin/main` |
| §3 第 3 条（管理窗口真实鼠标，验证对象已随外壳移除） | **当时的记录（2026-11-07 起不可复跑）**。原记录：未点任何会改变真实状态的按钮。终止前取证 pid 24684：CmdLine `"...\windows-app\Superagent\Superagent.exe" --no-sandbox --disable-gpu --manage`，CreationDate `2026-11-07 16:15:37`，ParentPID 37308（ParentAlive=False），Responding=True / 42 线程 / WS 97.9 MB / MainWindowTitle 空 / Listening=0 / TotalConns=0；`Stop-Process -Force` 后复核 dead。checkout 构建缺 `port-probe.js`，启动即 `Error: Cannot find module '/port-probe.js'`；把 `windows-app\port-probe.js` 复制到 `windows-app\Superagent\resources\app\` 后，用 `--no-sandbox --force-renderer-accessibility --manage` 重开（pid 44556，日志 `[instances] window ready: Superagent 实例`）。UIA 树读到完整页面：标题「Superagent 实例 · 一个上下文边界一个窗口」+ 一行 `Main/default` + 状态目录 + 「打开」按钮，与 `--list-instances` 逐项一致（仅 JSON 的 `port: 0` 未在窗口渲染）。真实鼠标点击表格行（element 13）与标题（element 10）两个只读区域；点后按钮文字仍为「打开」，`config/instances.json` mtime `2026-11-07T16:15:31` 与 sha256 未变，无新增 Superagent 实例进程，`app.log` 无 `[instances] opened instance`。窗口唯一按钮「打开」会 spawn 一个新实例（写操作），按边界未点，留给业主在场时验。另：RayLink 远程会话下 DWM 截图与 `CopyFromScreen` 对该窗口内容恒为全黑，本次以 UIA 树 + 文件/进程/日志作证据 |
| 文档收口 ① | `docs/WINDOWS-SETUP.md` §12.2「纪律注入的耐久性」按上述真实返回值改写为 **revision 8 / 标记已生效** |
| 文档收口 ② | `docs/016-multi-instance-app.md` §8 第 2 条改为：端口探测已做（`port-probe.js` + `resolveOverlayPort()`），仍缺多实例同时运行时的显式冲突呈现（2026-11-07 外壳移除后，`docs/016` 已改为历史记录；`port-probe.js` 与 `resolveOverlayPort()` 不再存在） |
| 文档收口 ③ | 外部排序表 `未完成事项条件核查与工作量排序_2026-11-06.md` 第 123 行由「未完成 8h」改为「已完成/已失效 0h」，依据 `docs/017-independent-layer.md:69-76` |
| §3 第 5 条（自包含 `tools\` 分支，验证对象已随外壳移除） | **当时的记录（2026-11-07 起不可复跑）**。原实现：解析逻辑抽成 `windows-app/tool-resolve.js`：`resolveTool(name, candidates, { appRoot, whichDir })`，安装根内的候选先于已知路径、已知路径先于 `where`；可执行 = `statSync` 是文件且 `size > 0`（零字节占位视同缺失，回落 PATH）。`windows-app/main.js` 的 `resolveTool` 改为委托该模块（注入 `{ appRoot: APP_ROOT, whichDir: whichExe }`）。单测 `tests/windows-tools.spec.ts` 三例全绿：`node node_modules\vitest\vitest.mjs run tests/docs.spec.ts tests/windows-tools.spec.ts` → `Test Files 2 passed (2)` / `Tests 9 passed (9)`（本文件 3 passed），`node node_modules\typescript\bin\tsc --noEmit` 退出 0。真机取证：把 `windows-app\Superagent\` 整份 `robocopy /MIR` 到临时安装根 `%TEMP%\dsh-tools-probe-20261107\Superagent`，造 `tools\git\cmd\git.exe` 与 `tools\gh\bin\gh.exe`（`C:\Windows\System32\where.exe` 的副本，不联网、不写盘，只用于证明解析），WMI 脱离启动（pid 7484），`%APPDATA%\Superagent\app.log` 实录：`[preflight] git: C:\Users\Doro\AppData\Local\Temp\dsh-tools-probe-20261107\Superagent\tools\git\cmd (bundled tools)`、`[preflight] gh: …\tools\gh\bin (bundled tools)`、`[preflight] pwsh: C:\Program Files\PowerShell\7 (where pwsh)`；同一时刻 `where git` = `C:\Program Files\Git\cmd\git.exe`、`where gh` = `c:\Users\Doro\gh-cli\bin\gh.exe` 都在 PATH 上，仍选 bundled。收尾：按 ParentProcessId 收集整棵树后终止（7484 / 29156 / 23000 / 6848 / 36436 / 25208），`Superagent.exe` 计数 0，`127.0.0.1:8330` 已释放，临时目录已删除，安装版 `DeepSeek Harness.exe`（13008 / 13416 / 25580 / 37872 / 40848，均 14:59:33 启动）未动。如实记两笔：①该次启动也拉起了 DSH 后端（pid 6848，cwd `~\.dsh\profiles\superagent`），因 `dsh-superagent` 锁已被另一实例持有，插件未激活（`Lock file is already being held`），与本条判据无关；②构建产物 `windows-app\Superagent\` 属 gitignore，两个改动文件只同步进该目录用于取证，未进仓库 |
| §3 第 5 条 · 推送 | `git fetch origin` 后 `git rev-list --left-right --count origin/main...main` = `0	1`（远端未前进）；`git push origin main` 输出 `dfd923e..dcbb7b2 main -> main`；推送后 `git status -sb` 回到 `## main...origin/main`，`origin/main` = `dcbb7b2` |
| §3 第 6 条（声明式配置 YAML） | **已完成**（实现提交 `49faf9e`）。实现：新增 `src/app/config-yaml.ts` 手写受限子集（无新依赖；`lib/index.js` 525 KB → 542.52 kB），`src/app/config-file.ts` 按扩展名分派（`.yaml`/`.yml` → YAML，其余 JSON），两种格式都先成普通对象再走同一个 `mergeDeclarative()` + `SettingsSchema`；`$prune` 在 YAML 下同为「剥离先于校验」；同 stem 并存时显式 `configPath` 优先；解析错误报 `line N, column M`，校验错误按「路径 → 行号」回查（`eval.mode (line 4)`）；`config-watch.ts` 按完整候选名（配置路径 + 同 stem 的 `.yaml`/`.yml`）过滤。单测：`node node_modules\vitest\vitest.mjs run` → `Test Files 76 passed | 1 skipped (77)`、`Tests 1242 passed | 48 skipped (1290)`，退出 0（含 `tests/config-yaml.spec.ts` 5 例、`tests/config-file.spec.ts` 7 例、`tests/config-watch.spec.ts` 6 例、`tests/docs.spec.ts` 6 例）；`node node_modules\typescript\bin\tsc --noEmit` 退出 0。等价性：`tests/config-file.spec.ts` 以同一份声明的 JSON 与 YAML 各走 `loadDeclarative()`，`expect(fromYaml.settings).toEqual(fromJson.settings)` 整体相等（含 `$prune` 删掉 `stale`），再逐块断言 `sources` 只剩 `github`、`policy.sources.github.allowed`、`executor.maxWorkers`/`prepare`、`eval` 与 `policy.rules`；拒绝用例断言到具体行（tab 行 2、`---` 行 1、重复键行 3、锚点/别名行 2、合并键行 1、缩进行 2、未闭合引号行 2），另有解析错误 `line 2, column 1` 与校验错误 `eval.mode (line 4)`。真实启动（**我会重启 superagent profile 后端用于取证**：临时 overlay 指向 `%TEMP%\dsh-yaml-probe`，`stateDir`/`configPath` 均在临时目录，端口 3097，禁用 inbox，不动真实 state；同目录故意并存 `settings.json`（`maxWorkers: 3`）与 `settings.yaml`（`maxWorkers: 2`），`configPath` 指向 `.yaml`）：stdout 实录 `dsh web: http://127.0.0.1:3097/?token=…`；不改代码的 fs 读取审计（`NODE_OPTIONS=--require trace.js`，仅记录探针目录）实录 `2026-11-07T10:09:15.806Z readFileSync …\overlay.yml`、`2026-11-07T10:09:22.133Z readFileSync C:/Users/Doro/AppData/Local/Temp/dsh-yaml-probe/settings.yaml`，`settings.json` 出现 0 次；`GET /orchestrator/api/state` 实录 `"load":{"running":0,"queued":0,"maxWorkers":2}`——解析的是 `.yaml` 且其内容已生效（不是并存 `.json` 的 3）。收尾：探针后端 pid 33732 及子树已终止，3097 无监听，`%TEMP%\dsh-yaml-probe` 已删除，真实 `~\.dsh\state\superagent` 未被写入。如实记一笔：DSH web profile 不装控制台日志 exporter（`cordis` logger 只写内存缓冲，`dsh-app-boot` 的 startup 文件只在启动失败时落盘），插件自身的 `dsh-superagent: applied the declarative settings in <path>`（`logger.info`）读不到 stdout/stderr；故用 fs 读取审计 + 管理 API 生效值证明「实际解析的是哪个文件」，未改产品代码 |
| §3 第 6 条 · 推送 | `git fetch origin` 后 `git rev-list --left-right --count origin/main...main` = `0	1`（远端未前进）；`git push origin main` 输出 `f720663..49faf9e main -> main`；推送后 `origin/main` = `49faf9e` |
| §3 第 7 条（实例级 Watchdog 统一视图） | **已完成**（实现提交 `84f9a07`）。实现：新增 `src/app/instance-status.ts`（版本化 `schema: 1` 契约；写出前 `InstanceStatusSchema.parse`；临时文件 + `renameSync` 原子替换、`mode 0600`；内容不变只 `utimesSync` 刷 mtime 作心跳）与 `src/app/instances-view.ts`（独立只读聚合器 + CLI `lib/instances-view.js --instances-status [--json] [--install-root <dir>]`，`InstancesView`/`InstanceReport` 为第 8/12 条的数据层）；`Runtime` 构造时先发 `starting`、此后每 10 s 发 `running`，`shutdown()` 先清定时器再发 `stopping`；`WatchdogLoop` 只新增只读 `lastTickAt`（决策与投递逻辑未改）；`tsdown.config.ts` 增 `instances-view` 入口。数据来源仅 `<installRoot>/config/instances.json`（数组或 `{instances}`，去 BOM）、各 `<stateDir>/instance-status.json` 的字段与 mtime、`<stateDir>.lock` 的 `statSync`、`pid` 存活；仅当 status 缺失且 `port > 0` 时才做一次只读 `GET /orchestrator/api/state`（`AbortSignal.timeout(1500)`）回退；不读日志、不打开 sqlite、不抢锁、不启停实例。单测 `tests/instances-view.spec.ts` 用 `vi.mock('node:fs')` 包住全部写/变更型 API 并记录调用，五 fixture 各出一份报告：活（status schema 1、pid 判活、mtime 新鲜、锁新鲜 → `running`）、死（pid 1002 不存在且锁仍在 → `dead`，reason 同时点名 pid 与锁）、锁残留（无 status、锁老 120 s → `stale-lock`）、坏 JSON（`{` → `unknown`，reason `is not valid JSON`）、schema 不兼容（`schema: 2` → `incompatible`）；聚合后断言 `mutationCalls == []`，且 `ViewIo` 代理只被取用 `existsSync`/`readFileSync`/`statSync`（其它名字直接抛错）。`pnpm test` → `Test Files 77 passed | 1 skipped (78)`、`Tests 1245 passed | 48 skipped (1293)`；`pnpm exec tsc --noEmit` 退出 0。真机（**我会启动两个探针后端用于取证**：临时 overlay 指向 `%TEMP%\dsh-instance-view-probe-20261107`，各自 `stateDir` 与端口 3097/3096 均在临时目录，禁用 inbox，不动真实 state）：两个后端启动后各写出 `instance-status.json`（`schema: 1`；`view.json` 里 alive 的 `writtenAt` 停在 `10:44:28.313Z` 而 `heartbeatAgeSeconds` 为 8，直接证明「内容不变只刷 mtime」）；强杀 dead 后端 pid 18072 留下 `state\dead.lock`（不触发 release）。聚合前后四类对比（先以 1.5 s 采样确认静默窗口，再跑聚合，再采样）：alive `lockTicks` `639296452083000000`、`walTicks` `639296450582666761`、文件清单 `instance-status.json,orchestrator.sqlite,orchestrator.sqlite-shm,orchestrator.sqlite-wal`、pid 38200 存活；dead `lockTicks` `639296450882390000`、`walTicks` `639296450582716687`、同一文件清单、pid 18072 不存在 —— `SAME: True`。聚合输出 alive=`running`（HEARTBEAT 8s、`0/3 +0q`）、dead=`dead`（reason `pid 18072 is not running; the state lock is still present (128s old); last change 2026-11-07T10:44:28.313Z`）。如实记一笔：两次独立取证之间 alive 的 `lockTicks` 从 `639296451632700000` 变为 `639296452083000000`，这是该实例自身 proper-lockfile owner 的 15 s 心跳，不是聚合器写的；同一窗口内前后完全一致。收尾：alive pid 38200 子树已终止、临时目录已删除（`Test-Path` = False）、探针进程计数 0、真实 `~\.dsh\state\superagent` 未被写入 |
| §3 第 7 条 · 推送 | `git fetch origin` 后 `git rev-list --left-right --count origin/main...main` = `0	1`（远端未前进）；`git push origin main` 输出 `ee08845..84f9a07 main -> main`；推送后 `origin/main` = `84f9a07` |
| §3 第 9 条（workspace 列表跨实例串台） | **已完成**（实现提交 `9af4a16`）。实现：新增 `src/app/instance-roots.ts`——`instanceRoots(stateDir, dshHome)` 是唯一规则源：`stateDir` 等于 profile 默认 `<DSH_HOME>/state/superagent` 时返回 `<DSH_HOME>/storages`、`<DSH_HOME>/sessions`（`scoped: false`，与改前逐字相同，`dshHomePath` 即 `resolve(DSH_HOME 或 ~/.dsh)` 后 `join`，测试以 `join(resolve(home), 'storages')` 断言相等）；其它 stateDir 返回 `<stateDir>/storages`、`<stateDir>/sessions`（`scoped: true`）。`dataHomeProblem` 给出「非默认实例但 `SUPERAGENT_DATA_HOME` 缺失/与 stateDir 不一致」的警告文本，`Runtime` 构造时经 `ctx.logger.warn` 打一次。组合层读不到 stateDir（`!!js` 沙箱只有 `process`、`dshHomePath`），故 `cordis.patch.yml` 用两条 `- id:` 行覆盖 `storage-json`/`session-persistence-jsonl` 的 `root`（两行 config 只含 `root`，不丢基础配置）：未设变量时求值仍是 `dshHomePath('storages')`/`dshHomePath('sessions')`，设置后为 `<SUPERAGENT_DATA_HOME>/storages`、`<SUPERAGENT_DATA_HOME>/sessions`。单测：`tests/instance-roots.spec.ts` 5 例（默认实例的逐字路径、非默认实例的根、尾斜杠同目录、警告的未设/空白/一致/不一致四输入、`dshHome` 的 `DSH_HOME` 优先级与空白回退）；`tests/bundle-patch.spec.ts` 改为在含 `storage-json` 与 `session-persistence-jsonl` 两行的基础树上应用补丁（与 DSH 的 Bundle → profile 层序一致），并新增一例断言两行 config 仅剩 `root` 且已替换基础值。`node node_modules\vitest\vitest.mjs run` → `Test Files 78 passed | 1 skipped (79)`、`Tests 1251 passed | 48 skipped (1299)`，退出 0；`node node_modules\typescript\bin\tsc --noEmit` 退出 0；`pnpm build` 通过。真机（**启动了 5 个临时探针后端**；CLI 无退役壳的 `--instance`，第二实例等价于同 profile 的另一进程 + 自己的 overlay；临时 `DSH_HOME=%TEMP%\dsh-ws-isolation-probe\home`，profile 配置复制、`dsh-superagent` junction 指向本仓库，`mode: local`，端口 3195/3196/3198/3199/3197，均 `--no-open`，不动真实 `~\.dsh`）：①串台复现（A=`a`、B=`b`，均不设变量）：`<临时 DSH_HOME>/storages/workspace.json` 同时列出 `a`、`b` 两个 workspace，`<临时 DSH_HOME>/sessions/` 同时有 a、b 两组会话目录；②隔离（C=`c`、D=`d`，均设 `SUPERAGENT_DATA_HOME` 为各自 stateDir，两个后端同时在跑）：`<c>/storages/workspace.json` 只有 `c`、`<d>/storages/workspace.json` 只有 `d`，互不包含；`<c>/sessions` 只有 c 组、`<d>/sessions` 只有 d 组；共享 `<临时 DSH_HOME>/storages/workspace.json` 的 SHA-256 前后一致（未被写入）；③单实例不变（`stateDir=<临时 DSH_HOME>/state/superagent`，不设变量）：workspace 与 Session 仍落在 `<临时 DSH_HOME>/storages`、`<临时 DSH_HOME>/sessions`，`<stateDir>/storages` 不存在。收尾：探针后端全部终止，临时目录已删除（先单独删除 `node_modules\dsh-superagent` junction），真实仓库与真实 profile 均 `Test-Path=True`，安装版 `DeepSeek Harness`（14:59 启动的一套）未动。如实记两笔：①`--no-open` 下 DSH 的日志 exporter 不落 stdout，警告本体由 `tests/instance-roots.spec.ts` 对 `dataHomeProblem` 的文本断言，探针 stdout 中未复现；②首轮全量有 1 例 `tests/service-script-windows.spec.ts` 5 s 超时（与本条无关，单跑该文件通过），第二轮全量全绿 |
| §3 第 9 条 · 推送 | `git fetch origin` 后 `git rev-list --left-right --count origin/main...main` = `0	0`（远端未前进）；`git push origin main` 输出 `2f37a79..9af4a16 main -> main`；推送后 `git status -sb` 回到 `## main...origin/main` |
| 桌面外壳移除（2026-11-07） | **已完成**（移除提交 `b408798`）。删除 **21 个跟踪文件**：`windows-app/` 的 19 个（`main.js`、`instances-window.js`、`instances.ps1`、`port-probe.js`、`port-probe.test.js`、`tool-resolve.js`、`build-portable.js`、`install.ps1`、`install.cmd`、`README.md`、`INSTALL.md`、`preload.js`、`package.json`、`package-lock.json`、`icon.ico`、`icon.png`、`instances.example.json`、`superagent.settings.example.json`、`启动 DSH-Superagent.cmd`）、根目录 `install.ps1`、`tests/windows-tools.spec.ts`；物理删除 gitignore 产物 `windows-app/Superagent/`（367.8 MB）与壳依赖 `windows-app/node_modules/`（380.6 MB），合计 748.4 MB。`.gitignore` 删 3 条 `windows-app/` 规则；`package.json` 没有指向壳的 script（空操作，`files` 白名单本就不含壳）；声明式示例迁到 `schema/declarative-settings.example.json`，`tests/config-schema.spec.ts` 改读该路径；`scripts/release-check.ps1` 去掉壳自带 `gh.exe` 候选；`tests/portability.spec.ts` 的 SKIP 去掉 `Superagent`；面板文案（`locale/*.json`、`src/client/locales.ts`）与 `lib` 重建后不再宣传桌面应用。`node node_modules\vitest\vitest.mjs run` → `Test Files 77 passed | 1 skipped (78)`、`Tests 1248 passed | 48 skipped (1296)`，退出 0（比第 9 条少 1 个测试文件、3 个用例，即被删的 `tests/windows-tools.spec.ts`）；`node node_modules\typescript\bin\tsc --noEmit` 退出 0；`pnpm build` 通过。文档同步在同一分支的下一个提交 |
| 外壳移除 · 第 3、5 条与第 7 条 | 原 §3 第 3、5 条的验证对象（管理窗口鼠标操作、自包含 `tools\` 分支）**随外壳移除而消失**，本文件只保留当时的记录并已标注不可复跑；**§3 第 7 条不同**：实例级只读聚合数据层是插件侧能力（`src/app/instance-status.ts` + `src/app/instances-view.ts` → `lib/instances-view.js`），不依赖外壳、仍然有效；它读取的 `config/instances.json` 由 `--install-root` / `SUPERAGENT_INSTALL_ROOT` 指定，格式不变。`docs/016` 的 §8 第 4 条（workspace 跨实例）已在第 9 条收口，`docs/016` 整体改为历史记录 |
| §3 第 10 条（面板改动不写回配置） | **已完成**（实现提交 `36f15be`）。现状：面板保存只写 `orchestrator.sqlite`；声明式文件在启动时**优先于**存储（`docs/009 §4`），所以配了 `configPath` 的实例重启一次，面板改的值就被文件旧值盖回去（旧文档 §7 记的就是「不写回」）。实现：新增 `src/app/config-write.ts`——`declarativeChanges()` 只取本次保存真正变化的叶子键（数组整体算一个值）；YAML 走行级补丁（命中的行只换值，保留键文本、行尾注释及其对齐空格、其余行逐字不动；文件里没有的键追加到所属映射末尾；被替换值的子树内注释随该值替换，这是行级写回的取舍并已写进 `docs/009 §11`）；JSON 按文件自身缩进重新序列化，键顺序不变；写前比对「本实例上次读取/写回时的 mtime + size + text」，任一项变了抛 `DeclarativeConflict`（HTTP 409，不覆盖）；补丁落盘前重新解析并逐键核对保存值，临时文件 + rename；失败抛 `DeclarativeWriteError`（HTTP 500，消息带路径）。写回发生在 `Settings.save` 的存储事务**之前**，所以失败时面板不会显示成功而磁盘没变；只对 `origin === 'panel'` 生效，`sync`/`tool` 不写回；目标只取本实例 `machine.configPath`（解析规则与读取一致），无 `configPath` 则仍只存数据库，绝不写 bundle/profile 的 `cordis.patch.yml` 或另一实例路径。`Runtime` 构造 `DeclarativeWriteBack`，每次应用声明式文件后 `observe()`；外部文件应用后按差异调用 `Store.bumpBlock()` 前进受影响块的 revision，让面板的旧 revision 保存同样得到 409。单测 `tests/config-write.spec.ts` 7 例：①YAML 只改 `maxWorkers: 2 → 4`，断言整份文件逐字等于「头注释 + 行尾注释 + 未动的 `prepare`/`eval`」；②同一文件交给 `loadDeclarative()`（启动加载路径）得到 `maxWorkers: 4`；③先 `observe()` 再手改文件（内容变化）/仅 `utimesSync` 前进 mtime，两次都抛 `DeclarativeConflict` 且文件保持手改内容；④目标路径落在普通文件之下，抛 `DeclarativeWriteError`；⑤两个实例各写自己的 `.yaml`，对方文件逐字不变，再交换写回；⑥JSON 改一个键后 `executor` 仍在 `eval` 之前；⑦经真实 `PUT /orchestrator/api/settings/executor` 落盘，文件逐字为「`# kept` + `maxWorkers: 4 # note`」。全量：`node node_modules\vitest\vitest.mjs run` → `Test Files 78 passed | 1 skipped (79)`、`Tests 1255 passed | 48 skipped (1303)`，退出 0；`node node_modules\typescript\bin\tsc --noEmit` 退出 0；`pnpm build` 通过。真机（**拉起 1 个临时探针后端并重启 1 次用于取证**：`--profile superagent --patch %TEMP%\dsh-writeback-probe-20261107\overlay.yml`，`stateDir`/`configPath` 均在临时目录，端口 3097，`mode: local`，禁用 github，`SUPERAGENT_DATA_HOME` 指向临时 state，不动真实 `~\.dsh` 数据）：文件初值 `executor.maxWorkers: 2   # two workers while trialling`，`GET /orchestrator/api/settings` 实录 executor `maxWorkers=2`；`PUT /orchestrator/api/settings/executor`（revision 1，`maxWorkers=7`）→ 200；`git diff --no-index` 原文件副本与写回后文件，**只有一行** `  maxWorkers: 2   # two workers while trialling` → `  maxWorkers: 7   # two workers while trialling`（头注释、行尾注释、`prepare`、`eval.mode: observe` 逐字未动）；终止后端后以同一 `stateDir`/`configPath` 重启，`GET` 实录 `maxWorkers=7`（文件旧值是 2，证明值来自面板写回而非文件）；外部把文件改成 `maxWorkers: 9` 后立刻用旧 revision 2 发 `PUT`（`maxWorkers=8`）→ **409**，文件保持 `maxWorkers: 9`（该次 409 可能由 revision 前进或 mtime/text 变化任一层给出，两层分别由单测③与真实保存路径覆盖）。收尾：探针后端已终止，3097 无监听，`%TEMP%\dsh-writeback-probe-20261107` 已删除，真实 `~\.dsh\state\superagent\orchestrator.sqlite` 仍在。如实记一笔：写回对「序列内部编辑」和「非空 flow 值」明确报错而不是猜改，`{}` 空映射会展开成块写法；这类文件需手改一次成块写法 |
| §3 第 13 条（`mode: local` 交付形态） | **已完成（默认值未动）**（实现提交 `ad3826c`）。现状：`mode` 默认 `github`；`local` 不装 GitHub Source、不探测 `gh`，工单从收件目录来，交付是 `agent/<工单短名>` 上的一次本地提交（不 push、不开 PR）。缺口即 `docs/022` P7-8：干净安装的 `executor.prepare` 默认空串，新工单目录被创建后为空（无 `.git`），worker 无法建分支/提交，P7-5…P7-7 不成立。实现：新增 `src/executor/local-workspace.ts`——`usesLocalWorkspace(mode, prepare)` 只在 **`mode === 'local'` 且 prepare 为空白** 时为真（`github` 默认与操作员自定义 prepare 均逐字不变）；`localWorkspaceCommands(name)` 是五条无远端命令：`git init -q -b main` → 仓库级 `user.name=dsh-superagent`/`user.email=superagent@localhost` → `git commit -q --allow-empty -m "ticket base"` → `git checkout -q -b agent/<name>`，命令集里没有 `remote`/`push`/`clone`（不推送是构造保证，不靠纪律）；`initLocalWorkspace` 先建目录再顺序执行。`DshExecutor.prepareDirectory` 在原 prepare 分支后接 `else if (usesLocalWorkspace(...))`，失败抛 `PrepareFailed`（不自动重试，空目录删除）；`ExecutorHost.machine` 由 `Pick<Machine, 'stateDir'>` 扩为 `'stateDir' \| 'mode'`，Runtime 本就传完整 `machine`。**默认值不变**：`Config.mode` 的 default 仍是 `github`；`docs/026` 给出「默认值该不该变 / 影响谁 / 怎么回滚」一页方案，建议是不变（翻转会让所有未显式写 `mode` 的存量安装静默失去 GitHub 轮询与 PR 交付，而 local 还有「关 GitHub Source + 收件白名单」两个显式门槛，且本机尚无干净安装全链路实测）。单测 `tests/local-workspace.spec.ts` 3 例：①判据矩阵——`local`+空/空白为真，`local`+命令为假，**`github`+空为假**（默认值锁定）；②命令集以 `checkout -b agent/<name>` 收尾且全文不含 `push`/`remote`/`clone`；③真实 git 运行（`GIT_CONFIG_GLOBAL` 先写 `user.useConfigOnly = true`，模拟 worker git 配置）：目录落在 `work/<name>`，当前分支 `agent/<name>`，`main` 上恰 1 个基座提交且作者 `dsh-superagent <superagent@localhost>`，`git remote -v` 为空、`status --porcelain` 为空，随后写文件并 `git commit -s` 成功，`%B` 含 `Signed-off-by: dsh-superagent <superagent@localhost>`。全量：`node node_modules\vitest\vitest.mjs run` → `Test Files 79 passed | 1 skipped (80)`、`Tests 1258 passed | 48 skipped (1306)`，退出 0；`node node_modules\typescript\bin\tsc --noEmit` 退出 0；`pnpm build` 通过（`lib/index.js` 568.66 kB）。真实探针（不跑后端、不动真实 state；直接加载 `src/executor/local-workspace.ts`，`execFile` 起真 git，临时根 `%TEMP%\dsh-local-workspace-probe-jdJ6PF`，`GIT_CONFIG_GLOBAL` 为 `useConfigOnly = true`）：判据实录 `local/blank: true local/set: false github/blank: false`；命令集实录 `["git","init","-q","-b","main"] … ["git","checkout","-q","-b","agent/local-probe-abcdef123456"]`；初始化后 `branch` = `agent/local-probe-abcdef123456`，`branches` = `* agent/local-probe-abcdef123456 main`，`base commit` = `e1fefc8 ticket base`，`author` = `dsh-superagent <superagent@localhost>`，`remotes` = `""`，`status` = `""`；再写 `note.txt` 并 `git commit -s`：`worker commit: work: the probe commit \| \| Signed-off-by: dsh-superagent <superagent@localhost>`，`head` = `69c934a work: the probe commit / e1fefc8 ticket base`，`commits on ticket branch: 2`。收尾：探针临时根已 `rmSync`（输出 `probe root removed: …`），探针脚本已删除，真实 `~\.dsh\state\superagent` 未被写入。如实记一笔：内置工作区只保证「干净安装也能在本地交出提交」，不替操作员找仓库；没有 prepare 时产出是自包含仓库，要对着自己的代码改仍按 `docs/026 §2` 把 prepare 指向本地基座；本机没有用真实模型跑完整写单，P7-5…P7-7 的端到端仍以单测 + 真实 git 探针为证据 |
| §3 第 13 条 · 默认值建议 | **建议不变，本轮未动**：`mode` 默认仍 `github`，`Config` 的 default 未改。理由与触发条件见 `docs/026 §3`：①翻转会让未显式写 `mode` 的存量安装升级后静默变 local；②local 仍需「GitHub Source disabled + 收件白名单非空」两道显式门槛，默认翻转只把可见报错换成两种空转；③本机缺一份干净安装的 P7 全表实测；④PR 交付是主线，local 是旁路。回滚路径（配置级 / 代码级 / 本轮功能级）见 `docs/026 §5` |
