# 贡献指南 — DSH-Superagent

## 提交前

1. 读根 `README.md` 与 [ARCHITECTURE.md](ARCHITECTURE.md)，先弄清组件边界再改代码。特别是一条硬边界：**`src/core/**` 与上游逐字节相同，领域引擎不改**；改动集中在平台层、面板、文档与测试。
2. 提交必须带 DCO 签名：`git commit -s`，身份用 GitHub noreply 邮箱。DCO 只要求至少一行 `Signed-off-by` 与作者邮箱一致；历史上 `c4d69a7`、`c731f49` 各多出一行（同一作者另一种邮箱写法），不影响门禁，属观感问题，不改写历史。
3. 跑本仓的测试与检查命令；失败不隐藏、不静默跳过：

   ```sh
   pnpm install
   pnpm typecheck
   pnpm vitest run        # 全量基线；tests/service-script*.spec.ts 偶发并发抖动时单独重跑该文件复核
   pnpm release:check -SkipOnline   # 离线跑结构、构建一致性与测试；在线检查被跳过时结论是 NOT VERIFIED（exit 2），不是 READY
   ```

4. `lib/` 是入库的构建产物且必须与新鲜构建一致：改了 `src/` 之后先 `pnpm build` 再提交。
5. 不提交密钥、token、连接串与本机绝对路径；构建产物默认不入库，唯一例外是第 4 条要求的 `lib/`。`local/` 与根 `AGENTS.md` 不入库。

## Pull Request

描述写清四段：

- **改了什么**
- **为什么改**
- **怎么验证**（命令、截图、日志）
- **哪些没做 / 已知限制**

改动涉及发布链、安装形态（`package.json` 的 `files` 白名单 / `lib` 打包）或依赖清单时，在描述里单独说明影响面。

## 代码风格

以仓库根的 `.editorconfig` 为准；提交前确认没有引入 CRLF 或制表符混用。

## 分支与合并

功能开发走 `feat/*`、`fix/*`、`ci/*`、`chore/*` 分支，完成后合入 `main`。

## 行为准则

参与本项目即表示同意遵守 [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)。
