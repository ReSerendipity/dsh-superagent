# 016 多实例桌面应用（外壳已移除）

> **2026-11-07：`windows-app/`、根目录 `install.ps1` 与 `tests/windows-tools.spec.ts` 已从仓库移除。**
> 本文只保留为历史记录：它说明当年的桌面外壳做过什么、为什么移除、现在用什么替代。
> 文中出现的 `Superagent.exe`、`instances.ps1`、安装根目录与 Release zip 均**不再是现有部件**，相关命令不可再执行。

## 1. 当年的能力

- **一个上下文边界一个窗口**：`Superagent.exe --instance <name>`，每个实例有自己的 `stateDir`、端口与 `gh-config` 凭据目录。
- **实例记录**：`<安装根>\config\instances.json`，每行记录 name / label / stateDir / port / `ghConfigFrom`。
- **应用内实例管理窗口**：菜单「文件 → 实例…」；命令行等价物 `Superagent.exe --list-instances`（打印 JSON 后退出）与 `--manage`。
- **安装器**：根目录 `install.ps1` 从 GitHub Release 下载 zip，装到 `%LOCALAPPDATA%\Programs\Superagent`；`build-portable.js` 负责打包。
- **端口探测**：启动时探测钉住的端口，被占则把 overlay 写成 `0`（系统分配），实现拆在 `port-probe.js` 与 `main.js` 的 `resolveOverlayPort()`。

## 2. 为什么移除

本项目定位是 **DSH 插件**，不是桌面应用。`windows-app/` 从未进入插件 tarball 的 `files` 白名单；官方自己正在做桌面端；外壳提供的多实例能力与插件侧的命令行多实例重叠。因此整目录连同构建产物、安装器与专属测试一并移除，历史留在 git 与 `CHANGELOG`。

## 3. 现在的替代

| 原外壳能力 | 现在怎么做 |
|---|---|
| 起第二实例 | 命令行第二 profile + overlay，见 `docs/015` §3 |
| 实例列表 / 跨实例健康汇总 | 插件侧只读聚合器 `lib/instances-view.js --instances-status [--json] --install-root <dir>`，见 `docs/015` §5 第 2 条 |
| 端口冲突 | 在每个实例的 overlay 里写不同的 `webserver.port`；不手工分配就写 `0` 让内核挑 |
| 凭据种子（`ghConfigFrom`） | 手动复制 `<stateDir>\gh-config\{config.yml,hosts.yml}`，见 `docs/015` §3 |
| 双击启动 / 安装包 | 不再提供；按 `README.md` 的插件安装路线走 |

## 4. 移除后的证据口径

- 原先针对外壳的验证（`docs/021` §3 第 3、5 条、`docs/015` §5 第 3 条的端口探测、`docs/022` 的 D 组验收）**验证对象已消失**，那些记录只能当历史，不能当作「现在已验证」。
- 只读聚合数据层（`docs/021` §7）是插件侧能力，读的是 `--install-root` 下的 `config/instances.json`，**仍然有效**。

## 5. 历史遗留项：workspace 列表跨实例（原 §8 第 4 条，已处理）

原记录：workspace 列表存在 `~/.dsh` 而非 `stateDir`，侧栏会看到别的实例创建的 workspace。

2026-11-07 已收敛：workspace 与 Session 根按实例解析，规则只有 `src/app/instance-roots.ts` 的 `instanceRoots` 一处。默认实例继续读 `<DSH_HOME>/storages` 与 `<DSH_HOME>/sessions`（路径逐字不变），其它 `stateDir` 各读自己的；迁移方式见 `docs/015` §5 第 4 条。
