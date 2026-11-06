# 023 同类项目功能矩阵（2026-11-06 实测）

> **为什么有这份文件**：判断"我们该往哪做"不能靠印象。2026-11-06 把 GitHub 上同方向仓库的源码逐个拉下来扫了一遍，结论写在这里，方法也写在这里，方便下次重跑。
>
> **方法**：`GitHub search/repositories` 以 `dsh-superagent` 检索（542 个命中），按描述筛出 Windows 移植与相关品类；对其中 14 个仓库下载 `codeload` 源码包，按**文件树 + 源码文本**判定能力（不读 README 自述）。`desktopApp` 一列另做人工校正，因为"文档里提到 electron"不等于"有 Electron 壳"。
>
> **样本局限**：只扫了这一批；星数与推送日期是抓取时点；`pprp/multi-superagent` 的源码包未成功解包，未逐项扫。

## 1. Windows 移植类

| 仓库 | 文件 | 文件树里的 Windows 层 | Electron 壳 | 安装器 | 收件目录 | `mode: local` | watchdog | 分片 | 声明式配置 | 交付记录投影 | 值守 guard | spec | Win 专属 spec |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **本仓库** | 289 | ✓ | ✓（源码保留） | 3 | **✓** | **✓** | ✓ | ✓ | ✓ | **✓** | **✓** | 71 | **3** |
| Check-mj/dsh-superagent-windows | 272 | ✓ | ✓ | 3 | ✗ | ✗ | ✓ | ✓ | ✓ | ✗ | ✗ | 70 | 3 |
| lezra/dsh-superagent-plus | 263 | ✓ | ✗ | 0 | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | 76 | 0 |
| cheng200606/dsh-superagent | 236 | ✓ | ✗ | 0 | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | 64 | 0 |
| vHao11/dsh-superagent | 246 | ✓ | ✗ | 0 | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | 69 | 1 |
| alnyx-dev/dsh-superagent-windows | 220 | ✓ | ✗ | 0 | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | 59 | 0 |
| buyou-claw/dsh-superagent-win | 219 | ✓ | ✗ | 0 | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | 59 | 0 |
| ColinStayInLife/dsh-superagent-windows | 218 | ✓ | ✗ | 0 | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | 59 | 0 |
| Phantomthedog/dsh-superagent-windows | 217 | ✓ | ✗ | 0 | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | 59 | 0 |
| lxhcxyjpl-dotcom/dsh-superagent-windows | 26 | 适配层 | ✗ | 0 | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | 4 | 4 |
| huanlin-labs/dsh-superagent-win-startstop | 12 | 启停包装 | ✗ | 0 | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | 0 | 0 |

## 2. 其他品类（不同问题域，只记形态）

| 仓库 | 形态 | 与本仓库的关系 |
|---|---|---|
| pprp/multi-superagent（★10） | 独立 profile `multi-sa`、端口 3084，多项目并行 | 与我们的多实例 + Router 分片同一问题域；它选了"一个 profile 服务多项目" |
| Laixiaomin001/dshm-local-superagent | Python，七个插件，本地队列 + SQLite 记忆 | 与 `mode: local` + 收件目录同一目标，架构与官方原型无关 |
| MYCF711/dsh-session-superagent（★14，npm 0.9.284） | 会话级唤醒，凭据不进模型 | 已发布到 npm，分发方式值得我们参考 |
| deepseekv41flash/dsh-superagent-panel（npm 0.2.5） | 只做面板入口 | 说明面板层也能单独分发 |
| Shuai-S 系列（钉钉/邮件/QQ/微信/企微 + relay） | 五个平台各一个 Source 插件 | 与我们 `inbox.ts` 同类：给引擎加事件入口 |
| thanatoscosmic-ai/pi-superagent | 基于 pi 内核重写领域逻辑 | 换宿主再实现 |
| back1ply/claude-superagent | 把工作流做成 Claude Code 插件 | 换宿主再实现 |

## 3. 结论

1. **"Windows 能跑"不是差异化**：至少 8 个独立仓在做，手法趋同（`.cmd` 垫片、`;` 分隔 PATH）。差异只剩工程深度：Windows 专属契约测试、服务钩子、值守层。
2. **本仓库独占的四项**（在这批样本中）：本地收件目录 Source、`mode: local`（无需第二账号/无需 GitHub）、交付记录按 `outbox` 凭据投影、**装进官方应用而不装第二个程序**。
3. **本仓库的短板**：分发只有 `git+https`（同类已有人发 npm/`.tgz`）；DSH 版本跟随要靠人手（0.2.2 已适配并实跑，见 `docs/021` §2.8）。
4. **血统关系**：`Check-mj/dsh-superagent-windows` 是本仓库的前身（`src/app/watchdog.ts`、`src/app/config-file.ts` 等在 2026-11-01 由它引入，本项目继承后继续演进）。它已在 2026-11-06 由外部贡献者推进到 DSH 0.2.2-rc.1。归属事实写在 `NOTICE`，不复述为"fork"。
5. **命名风险**：`dsh-superagent-*` 同名仓很多，用户容易装错；README 首段必须写清"非官方产品 + 上游归属 + 本构建地址"。

## 4. 复跑方法

```powershell
gh api -X GET search/repositories -f q='dsh-superagent' -f sort=updated -f per_page=40 `
  --jq '.items[] | [.full_name, .stargazers_count, .pushed_at] | @tsv'
# 对候选仓库：拉源码包后按文件树判定能力，别用 README 自述
curl -sL "https://codeload.github.com/<owner>/<repo>/tar.gz/HEAD" -o repo.tgz
```
