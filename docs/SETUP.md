# SETUP

Instructions for an agent that installs dsh-superagent for its operator. If you are a person, ask your coding agent to read this file and follow it.

## 1. Install

- In DeepSeek Harness: **插件 → 添加插件**, paste `@reserendipity/dsh-superagent`; or run
  `dsh plugin --profile <name> add "@reserendipity/dsh-superagent"`.
- Requirements: Node.js 22.19+ or 24+, git 2.28+, and a model provider configured in DeepSeek Harness. No other package is required at install time: the repository ships `lib/`.
- **Do not ask for a GitHub account, GitHub CLI, repository, or profile patch.** Local mode is the default and GitHub delivery was removed (see [`026-local-delivery.md`](026-local-delivery.md)).
- `stateDir` is optional: unconfigured, the plugin derives `<DSH home>/state/<profile>-superagent` (`state/superagent` for a profile named `superagent`). Set it in the profile's `cordis.patch.yml` only to choose another directory or run a second instance. A copyable example is [`examples/profile.cordis.patch.yml`](../examples/profile.cordis.patch.yml).

## 2. Nothing else is required for the default flow

- A fresh install is local: the inbox Source is mounted and enabled, the default admission policy includes its local sender `local`, and no `mode` or allow-list needs to be written.
- The inbox is `<stateDir>/inbox/` by default. Dropping a Markdown `.md` file there is one request; the result and reply file land under `<stateDir>/inbox/done/`. The directory and polling interval can be changed in **设置 → 来源**.
- Delivery is a local commit on the ticket branch (`agent/<name>`) under the ticket workspace, for a person to review and merge. Nothing is pushed and no pull request is opened.
- Optional: **设置 → 总管模式** turns on chief-of-staff chat dispatch. New main chats then keep only dispatch/read tools; tasks dispatched by one chat share that chat's dedicated workspace, and the worker's result returns verbatim when the ticket ends. It is off by default.
- Optional Feishu: enable `dsh-superagent-feishu` in the profile and configure the bot's strict-mode `lark-cli`, as described in [`006-deployment.md`](006-deployment.md) and [`WINDOWS-SETUP.md`](WINDOWS-SETUP.md). This does not require GitHub.

## 3. Verify and hand over

- `scripts/dsh-superagent status` exits 0 and reports no setup problem; the **DSH-Superagent** entry in the sidebar opens the management panel.
- Try it by dropping a `.md` file into the inbox (or using the panel's dispatch action). A Ticket appears on the Execution page; its reply is written under `done/`.
- Tell the operator where the inbox and its `done/` replies are, and that the default is local commits for them to merge.
- If a check fails, read the problem code shown by the panel or status command and the Troubleshooting section of [`006-deployment.md`](006-deployment.md).
