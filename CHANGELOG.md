# Changelog

All notable changes to **DSH-Superagent** — the Windows deep-adaptation of the official
[`dsh-superagent-prototype`](https://github.com/deepseek-ai/dsh-superagent-prototype) — are recorded here.
Upstream behaviour is tracked in [`WINDOWS-DELTA.md`](docs/WINDOWS-DELTA.md); this file records the adaptation.

The npm package id stays `dsh-superagent` (plugin id, profile dependency and internal paths); only the displayed
product name changed to DSH-Superagent.

## [Unreleased]

### Removed — the desktop shell (`windows-app/`)

The project is a DSH plugin, and the Electron shell was outside the plugin tarball's `files` allowlist. `windows-app/` (19 tracked files: `main.js`, `instances-window.js`, `instances.ps1`, `port-probe.js`, `tool-resolve.js`, `build-portable.js`, `install.ps1`, `install.cmd`, `preload.js`, the icons, the example configs and the portable launcher), the root `install.ps1` and `tests/windows-tools.spec.ts` are removed from version control; the gitignored build output (`windows-app/Superagent/`, 367.8 MB) and its `node_modules/` (380.6 MB) are deleted from disk. The three `windows-app/` rules in `.gitignore` are gone; `package.json` had no shell script to remove. The declarative settings example moved out of the shell to `schema/declarative-settings.example.json`, where `tests/config-schema.spec.ts` now reads it. Historical entries below are unchanged; the removal record and the surviving plugin-side capability (the read-only instance view) are in `docs/021` §2.5 and §8.

### Added — community health files and public-README readiness

The repository is still private, and the public-README obligations (bilingual summary, real screenshots with
provenance, badges, Topics) only bind when it goes public. They are prepared now rather than at flip time: the root
README gains an English section, four honest badges, and two screenshots taken this round from a real running
instance (build `0426b6e`, fresh state, captions describe exactly what is visible); `SECURITY.md`,
`CODE_OF_CONDUCT.md` and `CONTRIBUTING.md` are derived from the governance templates with this repository's real
channels (private advisory reporting, DCO sign-off, the actual test and release-gate commands). No behaviour
changed; `docs/021` §2.15 records the accompanying pin upgrade to `0426b6e`, a real-Electron re-run of the FR-5
storage-denied criterion, and one packaging gap found on the way (the plugin `files` allowlist does not ship
`schema/`, so the editor-completion file only exists in a checkout — recorded in `docs/009` §10, not yet fixed).

### Added — the declarative settings file is applied on save, not on restart

Saving an edit to the file `configPath` names used to mean a service restart: `loadDeclarative` ran once inside
`Runtime.initialize()`, before setup. The first apply now installs a watcher (`src/app/config-watch.ts`) and a
later save re-applies the file through the same path, so Policy, Execution and Prompt edits land without leaving
the panel or restarting the backend.

The watcher rests on three details. It watches the **directory**, because VS Code and Notepad++ save by writing a
temporary file and renaming it over the target — a handle on the old inode dies silently at that rename. It
filters by basename, so a neighbouring file in the same folder is not a settings change. And it debounces,
because one save emits a burst of events: four writes produce one apply, not four.

A change to the **set of Source instances** still restarts once, unchanged: a Source's polling loop is mounted
with its plugin and cannot be added or removed under a running pass. What changed is the blast radius — before,
every edit restarted; now only that one kind does, and the log still names the transition.

Fail-open is preserved: a save that breaks the JSON logs one warning and the previously applied settings stay in
force. `tests/config-watch.spec.ts` pins the watcher's properties (one save one callback, neighbour ignored,
atomic rename survives, close is final); the negative control that drops the basename filter turns the neighbour
case red, so the guard is real and not vacuous.

### Added — a JSON Schema the editor can follow while the settings file is written

The declarative settings file was validated only when the runtime read it, so a typo in a block name looked fine
until the next restart. `src/app/config-schema.ts` now generates `schema/declarative-settings.schema.json` from
`SettingsSchema` — generated, not a hand-kept copy, because a stale copy marks a valid field as an error and
teaches the team to ignore the squiggles. Three properties are deliberate: every block stays optional (a partial
file is a safe overlay), an unknown top-level key is rejected (a typo fails at the editor instead of silently
keeping the stored block), and `$prune` is added by hand because the loader reads it before validation. A file
opts in with one `$schema` line — see `docs/009` §10. `tests/config-schema.spec.ts` compares the committed file
against a fresh generation, with a negative control that deletes one block and expects the comparison to fail, so
"the file exists" and "the file is current" stay distinguishable. Regenerate after changing a field:
`node --experimental-transform-types scripts/export-settings-schema.ts`.

### Changed — this machine's panel overlay now carries the factory discipline

Factory defaults gained the discipline text on 2026-11-06, but a profile keeps whatever the panel saved *before*
that change: the stored revision wins over the files. This machine was still on `revision 5`'s
`DORO-DISCIPLINE-V1`. The three sections were re-saved from `prompts/team/*.md` as `revision 8`
(`source: panel`, `previousRevision 7`, `skills.orchestration-discipline` preserved), so `current` and `defaults`
now carry the same `VERIFICATION-DISCIPLINE-V1` marker. The check is the marker names in the store, not the
existence of the files — see `docs/021-feature-evidence.md` §3.2.

### Fixed — a `mode: local` ticket gets a working git workspace without a prepare command

On a clean install, `executor.prepare` is blank, so a local ticket's directory was created empty (no `.git`); the
worker could not create a branch or commit, and the P7 delivery criteria did not hold. `src/executor/local-workspace.ts`
now builds a self-contained workspace when **and only when** `mode: local` and `prepare` is blank: `git init -b main`,
one empty `ticket base` commit under the repository-local placeholder identity `dsh-superagent
<superagent@localhost>`, then `git checkout -b agent/<ticket name>`. The command set contains no `remote`, `push` or
`clone`, so "never pushes" is structural rather than disciplinary. `mode: github` and an operator-supplied `prepare`
are byte-for-byte unchanged. `Config.mode` still defaults to `github`: whether to flip it is an owner decision with a
rollback plan in `docs/026-local-delivery.md`; the implementation, its unit tests and the real-git probe are recorded
under `docs/021` §3 第 13 条 (`ad3826c`).

## [0.4.0] — 2026-11-06

### Added — the Policy as three questions a person already asks

The 评估 settings explained itself only to someone who knew the domain: rows of receiving scopes against
sender-list membership and whether a message mentions the agent, each cell choosing 明确的请求 / 推断的候选 /
忽略. The page now asks 谁可以派活 / 哪些消息自动接 / 哪些只记录, and keeps the cell-by-cell table folded under
**高级：逐格准入表**. These are not two settings: both views read and write the same
`policy.sources[<source>].admission[row][cell]` through `cellAdmission` / `withCellAdmission`, so a value the
plain form shows is the value the table would have saved, and the gate in `src/policy.ts` is untouched.

Which group a question belongs to is derived rather than written out — a cell that can hold an explicit request
is a question about opening work, the rest are questions about recording, and a scope that does not receive that
kind of message is not asked about at all. 名单里的人点了名 is a fixed line, because no setting makes it weaker.
The recording group names the current accept mode, since whether a recorded candidate becomes a Ticket is the
mode's decision, not the table's.

### Added — three styles to pick instead of writing policy prose

The three team sections (沟通方式 / 工单范围 / 交付要求) were 18,331 bytes of English that a person had to read before
changing how the agent talks. Above the section list there is now a style bar - 极简中文, 详细带证据, 只报结果 - which
fills all three sections at once and reads back as the current style until a single character is edited, then it says
"自己写的". Saving goes through the existing prompt revision path; nothing new is stored.

A style must not trade away the discipline that lives in the same three sections, so the rules are kept once in
`src/app/prompt-presets.ts` and re-attached to every preset: returning results to the source conversation, a PR not
meaning merged, silence by default, the automated-agent line on GitHub, no fabricated PRs, no auto-merge from the
agent account, never approving for a reviewer, never weakening a check, signed-off commits, no claimed PR in local
mode, and never writing the delivery reply file by hand. `tests/prompt-presets.spec.ts` names each of those in every
preset, requires a preset to be shorter than the built-in text, and fails if a style file exists that no preset reads.

### Added — a three-step card on the first open

Overview now opens with 接上一个来源 / 派一张工单 / 看回信 for a browser that has not dismissed it. It is a card, not a
dialog: the guide would otherwise block the very actions it teaches, and step two is a button that puts the cursor in
the dispatch box below. Whether a Source is connected is read from that Source's own health, not from a non-empty
repository setting, so someone whose polls keep failing is told the truth rather than being counted as set up.
"不再显示" remembers one browser key; "稍后再看" remembers nothing and the card returns next open - the two buttons are
asserted to differ. The mark is per installation, not per language, and when storage cannot be read the card stays
away rather than nagging (that last branch is written but not tested; docs/022 §14 FR-5 says so).

### Changed — the glossary entry is a word beside the title, not a question mark

The glossary was always there as an icon-only button in the toolbar: a shortcut for people who already know the
terms, and a mystery for everyone else. It now sits beside the panel title with 术语表 written on it, on every page,
and the duplicate icon button is gone - one entry per concept. The dialog itself is unchanged. The storage-denied
branch of the first-run card, previously only written, is now tested by swapping `window.localStorage` for a getter
that throws and asserting the card stays away while the page still works (and that the getter was actually read).

### Fixed — the build now carries its own dependencies

Installing the plugin from a local directory in DeepSeek Harness records a `link:` dependency, and pnpm installs no
dependencies for a linked package: activation failed on `proper-lockfile`, and after that was worked around by hand,
on `zod`. `lib` is now self-contained — `zod` and `proper-lockfile` (with its three) are bundled and the package has
no install-time dependencies left — so the git address, the tarball and the local directory all start the same way.
The cost is measured: `lib` goes from 1,137,581 to 1,418,235 bytes (+24.7%), `index.js` from 476 to 519 kB (gzip 136
to 145 kB). `tests/release-invariants.spec.ts` scans every built file and allows only the host's own packages, node
builtins taken from `node:module` rather than a typed-out list, and React for the panel bundle, with both a positive
and a negative control.

### Changed — the judgments that hold it together

`docs/022` §12 fixes what counts as proof: the group split is asserted as a set difference over the cells a
scope can receive, a choice round-trips in both directions (form writes → table reads back, table writes → form
moves), and a scope receiving nothing must not be offered a question about it. `docs/005` describes the groups
where the table used to be described. Every existing panel case was kept; three selectors changed because fields
moved into sections and the table left the default screen, and the collapse is now asserted instead of assumed.

## [0.3.0] — 2026-11-06

Runs on DSH 0.2.1 and 0.2.2, installs from one tarball, and no longer needs a second program or a second
GitHub account. Everything below is measured on this machine unless the text says otherwise.

### Changed — an independent history, rebuilt from the same tree

The history was rebuilt on 2026-11-06: the old branch held 120 commits; excluding the upstream baseline root
`6337fc8` leaves the 119 own commits (85 of them authored by `windows-port@localhost`) that became three, with
the tree byte-identical including the executable bit on `scripts/dsh-superagent`. (`git rev-list --count --all`
reads 121 only because the read-only `upstream/main` ref shared the clone.) The upstream baseline moved from a
tag to `.upstream-baseline`, because a rebuilt history cannot carry a tag pointing at
an upstream commit, and upgrades became "diff upstream against that SHA and port by hand" (WINDOWS-DELTA §5).
Old tags were removed locally and on the remote, `reference` was dropped, and `v0.3.0` is the first tag on
the new history. A full bundle of the previous history is kept outside the repository
(`dsh-superagent-full-20261106-201647.bundle`). NOTICE keeps the credit to upstream and to the author whose
work originated parts of the Windows layer - that is attribution, not lineage.

### Added — dispatch a ticket from the panel, and stop the internal presets looking like entry points

Two of the panel-review findings are fixed. The overview now carries a "派一张工单" form: a title and an
optional body become an ordinary inbox file, so a person who never leaves DeepSeek Harness still dispatches
through the same Source, evaluation and `done/` reply path as a dropped .md file; with no inbox Source
enabled the route refuses with the exact fix ("Settings → Source", or ask on GitHub). `POST
/orchestrator/api/tickets` is covered by a route test that asserts the file lands in the inbox and by a
panel test that fills the form and checks the success line.

The two presets the plugin registers were showing up in the mode picker as if a person should choose them.
They are now `[内部] dsh-superagent 执行器` and `[内部] dsh-superagent 主 Session`, and their descriptions
open with "普通对话请选「标准模式」" - DSH has no setting that hides a preset row, so the name is the only
guard. This matters because a manually created session never passes through `sessions.ensure()`: it gets
neither `orchestrator_*` tools nor the ticket bindings, only the preset's trimmed tools (read-only files,
5-second shell).

docs/025 records the seven findings, what changed, and the next three candidates in priority order.

### Added — one line that answers "is it running right?"

The panel could show every health part and every problem, but an operator had to assemble the answer that
`scripts/dsh-superagent status` gives as an exit code. The overview now leads with a runtime verdict folded
from the setup problem and the live problem list: 等待配置 (CLI 3), 部件报错 (CLI 2), 处理已暂停, or 正常
(CLI 0). "Not running" (CLI 1) cannot be shown from inside the panel - a rendered panel proves the backend
runs - and the line says so. Pinned by a panel test that asserts both the rendered verdict and the pure
`verdictOf()` mapping for all four inputs.

### Added — DSH 0.2.2 compatibility

Checked against the real `@deepseek-ai/dsh@0.2.2-rc.1`, not inferred: 0.2.2 removed
`sessionController.inspect()` and returns browser-wire events from `page({ address, maxMessages }, signal)`.
One build now serves both runtimes — `transcript()` prefers `page()` and falls back to `inspect()`, the
transcript mapper accepts the wider `{ type, data }` shape, and `webServer.port` is read as optional
(`?? 0`). `engines.dsh` and the `@deepseek-ai/dsh-*` peers became `>=0.2.1-alpha.2 <0.3.0`; the loader
already evaluates ranges with `includePrerelease`, so this is the same acceptance as before, written out.
Verified by booting the profile on 0.2.2-rc.1 (no skipped bundle, `setup.problem = null`, 11 health parts
ready) and running one read-only inbox ticket end to end. A contract test pins the `page()` branch by
removing `inspect()` and making it throw.

### Added — one-command install from a tarball

`pnpm pack:plugin` builds `dist/dsh-superagent-<version>.tgz`, writes its `.sha256` and records the digest
in `dist/checksums.json`; installing is
`dsh plugin --profile <name> add "file:<abs>/dist/dsh-superagent-<version>.tgz"`. Verified by installing
into a throwaway profile (dependency recorded as `file:`, bundles appended, full package contents, version
0.3.0) and booting it to 11 ready health parts. The release gate changed with it: the two checks that
looked for a retired desktop zip now build the tarball, assert its checksum file and required entries,
and — online — compare the digest this checkout builds with the one the release carries.

### Added — the desktop application is now verified by us, on this machine

`docs/021` §2 used to be six rows that all said 实测, and every one of them described Check-mj's
machine under a restricted token (`DSH_HOME` and `SUPERAGENT_STATE_DIR` pointed at temp directories).
This is the first build, install and run performed here: `build-portable.js` → 368 MB shell →
`install.cmd -Force` (exit 0) → double-click path, no environment overrides, real `%USERPROFILE%\.dsh`.
The shell started the backend (`pid 16412`), `[ready] backend URL: http://127.0.0.1:13393/ (10379ms)`,
the panel rendered (`document.title: DeepSeek Harness`), no EPERM anywhere in the first-ever `app.log`,
and the backend it spawned answered `setup.problem = null` with **12 health parts, each named ready**.
`docs/022` §9 now carries D-1…D-8 so the next person can rerun the same judgement, and §12.2 of the
ops manual loses the row that said the normal-user path "没人跑过".

### Fixed — five inherited 实测 claims this machine disproved

- **Install root is 368 MB, not ≈500 MB, and there is no `tools\` directory.** The build does not
  produce it and the installer does not copy it; the old figure came from a machine where git/gh had
  been placed there by hand.
- Consequently preflight does **not** report `bundled tools`: `git: C:\Program Files\Git\cmd (known path)`,
  `gh: … (where gh)`, `pwsh: … (where pwsh)`. The self-contained branch remains untested here, so
  "ships its own git / gh / PowerShell 7" is credited to the other machine, not claimed as ours.
- The window title is `DSH-Superagent` (`APP_TITLE`, and `page-title-updated` is prevented and forced
  back), not `Superagent`.
- The `[ready] backend URL` line **never contains a token** - the shell strips the query before logging
  it and redacts it in `did-finish-load`. The token URL is what the backend prints on stdout.
- Shortcuts are `DSH-Superagent.lnk` on the Desktop and `%APPDATA%\…\Start Menu\Programs\DSH-Superagent\DSH-Superagent.lnk`.
  Following the old docs (`Superagent.lnk`, no subfolder) finds nothing; `WINDOWS-SETUP` §1.2/§1.3/§3.6/§3.7/§13.1,
  `windows-app/README.md` §1 and `windows-app/INSTALL.md` 卸载 all now name the real paths, and the
  checklist entries were re-run against this machine.

### Fixed — the shipped discipline does not override a stored panel revision

`docs/021` §3.2 said the durability gap was closed. It is closed **for new profiles**. Measured against
the running backend: `GET /orchestrator/api/prompts` returns `defaults` carrying `VERIFICATION-DISCIPLINE-V1`
(10 093 / 2 738 / 5 182) while `current` — `revision 5`, `source: panel` — still carries the older
`DORO-DISCIPLINE-V1` and does not contain the new marker. A profile that already stored its own text wins,
silently. `docs/022` §8 turns that into criteria P8-1…P8-3: any claim that depends on the discipline must
name the profile and compare `current` with `defaults`, and is 未证 otherwise.

### Added — one more build trap in §3.6

`npm install` in `windows-app` finished in one second ("added 13 packages") without downloading the
Electron binary; `build-portable.js` then produces a shell that cannot start. The gate is that
`node_modules\electron\dist\` exists and is ≈368 MB; the fix is `node node_modules\electron\install.js`
with `ELECTRON_MIRROR` set.

### Added — the plugin can live inside the official DeepSeek Harness app

No second program is required. The official application boots `~/.dsh/profiles/desktop` (read from its
own process command line), that profile already carries a third-party plugin, and the loader's rule is
"an own `engines.dsh` range decides alone" - our `^0.2.1-alpha.2` against the app's `0.2.1-rc.5`
evaluates true. Installing through 插件 → 添加插件 with a GitHub repository address plus a full commit
produced a self-contained copy in the profile (`dependencies`, `dsh.profile.bundles`, and
`node_modules/dsh-superagent`) without dragging any `@deepseek-ai/*` package in beside it, and after a
real quit-and-restart the sidebar shows the DSH-Superagent page with both sources 运行中. One read-only
inbox ticket then ran end to end: acknowledgement plus four items with command, non-empty output and
exit code, and every claim re-checked on disk by the operator (HEAD `97fb44b`, empty porcelain, no
`agent/*` branch anywhere).

Two traps worth naming: `dsh plugin --profile desktop add` is refused outright
(`profile "desktop" is managed exclusively by the Electron application`), so the app's own page is the
only entry; and the main component reports 异常 until the profile supplies `stateDir`, which the bundle
deliberately leaves to the profile. Closing the window does not restart anything - it hides to the tray.

What this route does not have: the shell's preflight banner, `app.log`, the click-to-restart failure
page, and `--instance`. `docs/021` §2.4 and `docs/022` §11 (A-1…A-9) carry the evidence and criteria;
`WINDOWS-SETUP` §1.3 now lists three run paths and §3.8 is the procedure.

### Known defect — the inbox discipline lets a worker write into the delivery record

Found while characterising the two `reply` blocks in one ticket's reply file. The detailed block's
timestamp has no milliseconds, but `src/sources/inbox.ts:69` stamps every append with
`new Date().toISOString()`, which always carries them; and opening `orchestrator.sqlite` read-only shows
that block's `msg:` id is **absent from the `outbox` table** while the acknowledgement and the second
reply are both present. So the detailed block was written straight into `done\…reply.md` by the worker,
and the pipeline only delivered a compressed restatement. Dedup is not broken - reply ids are
`key('reply', triggerId, text)`, so different text legitimately yields different ids.

The cause is a clause shipped in 0.2.1's defaults: `prompts/team/delivery.md:34` says evidence belongs in
"the delivered message itself - for an inbox ticket that is the reply file under done/". That equates the
delivered message with the file the Channel writes, and the worker holds both the task file name
(`DSH_SUPERAGENT_INBOX_FILE`) and file-write tools, so it can compute the path and write there. Two
consequences matter: the durable record now contains content that was never delivered, and anyone
auditing `done/*.reply.md` as "what went out" is wrong. **Fixed the same day**: that clause now reads
"Evidence goes in the result text you hand back for delivery: the Channel writes it into the delivered
message, which for an inbox ticket is the reply file under done/, the only durable record. Never write
that reply file yourself, and never put evidence only in an internal report." `model-surface`'s budget
gate passes (7 tests). The machine-checkable rule now lives in `docs/022` A-9: every `msg:` marker in a
reply file must have an `outbox` row, and a marker without one means that ticket's evidence is not
proven. It was proven end to end the same day - see the two sections below.

`scripts/a9-check.js` now makes that rule executable: it opens `orchestrator.sqlite` read-only and
reconciles every `<!-- msg:X -->` marker in `inbox\done\*.reply.md` against the `outbox` table, exiting
1 on an orphan (verified). Its first run found **two** orphans, not one: besides today's
`in-app-mode-a-check.md` block, `post-move-check.md` carries one from the earlier standalone-profile run
(03:26:40 with no milliseconds, appended after the delivered 03:23:46.484Z block). Both share the
signature "no milliseconds, no outbox row", so neither came from `inbox.ts:69`, and the problem is not
specific to hosting inside the official application.

Which is the uncomfortable part: rewording the prompt removes the invitation, not the capability - a
worker holding file-write tools can still edit the delivery record. The mechanical fix would be to make
the reply file a projection rebuilt from `outbox` rows rather than an append log, so foreign blocks
disappear at the next delivery; that is a product decision and is left open.

### Verified - the reworded discipline reaches the live prompt (one clean run)

Reinstalling inside the official application stayed blocked: the foreground kept being taken by other
windows (z-order read `Qoder CN > msedge > DeepSeek Harness`), coordinate clicks were refused five
times for the same reason, and the UI route was abandoned rather than fought. The equivalent host is the
`superagent` profile, which `link:`s the checkout and therefore reads the reworded file - driven entirely
through a `--patch` overlay against a throwaway state directory, `mode: local`, and a `configPath` seed
declaring only the inbox source and its allow list. Result: `setup.problem = null`, one read-only ticket,
`scripts/a9-check.js` reporting 2 markers and 0 orphans with both timestamps carrying milliseconds, the
worker quoting the new sentence from its own instructions and reporting HEAD `53db868`. Sample size one:
this proves "it did not bypass the Channel this time", not "it cannot".

### Added - the reply file is rendered from delivery receipts, proven by planting a forgery

The capability itself is now closed off. `Store.receipts.delivered(thread)` returns a conversation's sent
receipts in order, `settle` records `sentAt`, the Channel contract takes an optional third argument, and
the inbox channel rebuilds the whole reply file from those rows plus the message being delivered. Proof on
a live host: after the acknowledgement landed, a block with id `deadbeef…` and the marker string
`FORGED-BLOCK-9137` was appended by hand; when the real reply delivered, both counts were 0, the two
legitimate blocks stayed in order, and `scripts/a9-check.js` reported 2 markers with 0 orphans (PASS).
Two contract tests cover the rendering and the receipt query; the full suite is 1202 passed / 48 skipped.

Noted rather than hidden: re-rendered block headers carry the receipt's `sentAt`, which lands 2-3 ms after
the header written at delivery time because the block is rendered before the receipt settles. And the
guard cleans a file only at that conversation's next delivery, so the two historical orphans stay exactly
as they are - they are the accident scene, not garbage to tidy.

Verified once more in the place that matters: the copy installed inside the official application was
uninstalled and reinstalled pinned to `116773f6…`, the app restarted, and the same planted-forgery test
run against its own backend - `msg:f0f0…` with the marker `FORGED-IN-APP-4421` vanished when the real
reply delivered, `scripts/a9-check.js` reported 2 markers and 0 orphans, and the worker reported HEAD
`116773f`. Two side effects of that pass are recorded rather than buried: a mis-aimed coordinate click
toggled the 智能体团队 experimental plugin on (bundles gained
`@deepseek-ai/dsh-experimental-agent-team-profile`), which was noticed by diffing against the profile
backup and turned back off, leaving `dsh-superagent` as the only difference from that backup; and four
stale workspace entries now point at the throwaway directories this work used and then deleted.

### Known gap - `mode: local` has no default prepare, so its write path is unsupported on a clean install

The ticket directory was created empty, no `.git`. `executor.prepare` defaults to an empty string, and the
configured command clones `%DSH_SUPERAGENT_GITHUB_REPOSITORY%` - a variable local mode has no value for.
So "commit on the ticket branch" has no branch out of the box, and criteria P7-5…P7-7 were previously
green only because the now-deleted scaffolding repository and a hand-written prepare script stood in.
P7-8 records the observation; P7-9 records that `mode: local` alone still leaves a `github: starting`
health part, because P7-1 assumes the Source is genuinely disabled. The read path is unaffected and is
what this run exercised.

### Changed — the desktop shell is retired on this machine

With the plugin living inside the official application, the second program became redundant and was
removed here: the install root (`%LOCALAPPDATA%\Programs\Superagent`, 368 MB) and the build output
(`windows-app\Superagent\`, 368 MB) are deleted, along with both `DSH-Superagent.lnk` shortcuts. Nothing
was running at the time and `git ls-files windows-app/Superagent` was empty, so no tracked file was
touched. Kept on purpose: all `windows-app` sources including `install.ps1` and `build-portable.js`, the
Electron cache under `node_modules\electron\dist` (so one command rebuilds the shell), and
`%APPDATA%\Superagent\` - `docs/021` §2.1's evidence is that `app.log`.

The consequence is written down rather than glossed: the §2.1 measurements can no longer be re-run in
place, criteria D-1…D-8 still hold but now mean "measured on 0.2.1, artifacts since cleaned", and the
three capabilities unique to the shell (preflight banner, click-to-restart failure page, `--instance`)
have no carrier on this machine. `docs/021` §2.5 and `WINDOWS-SETUP` §1.3 carry the restore recipe.

### Known gap — no desktop release asset

The Release for 0.2.1 has no `*-win-x64.zip` asset and `install.ps1` has no checksum entry for it, so
`pnpm release:check` keeps those two checks red - they are the only publish items left open. Uploading a
368 MB asset is a public write and waits for an explicit go-ahead (D-7).

> While writing this section the release gate caught a self-inflicted edit: adding `[Unreleased]` above
> `[0.2.1]` had swallowed the `[0.2.1]` heading, so the two releases merged into one section and
> "changelog has this version" turned red. Restored in the same change; the check is the reason it was
> noticed at all. **The same class of mistake recurred twice more today** - an append that ate
> `docs/021`'s `## 3.` heading, and an edit that rewrote the app profile's model provider line into a
> placeholder string. Both were caught before commit by re-reading headings and by `diff` against the
> backup taken first. Lesson recorded because it is now a pattern, not an accident: when an edit's
> `old_string` is a heading, the replacement must repeat that heading, and any file edited outside this
> repository gets a `diff` against its backup before moving on.

---

## [0.2.1] — 2026-11-06

The tag `v0.2.0` was cut before these two landed, so anyone installing `#v0.2.0` got neither the shipped
discipline nor the raised evaluation budget - confirmed by installing both refs and diffing the result.
0.2.1 exists to make the tag match the work.

### Changed — the repository moved to its permanent home

- The checkout lived at `Documents/deepseek-harness/default-workspace/winfork-src`, inside another
  application's workspace, and the directory name did not match the repository name. It is now at
  `APP/repository/dsh-superagent`, beside the other repositories. The profile's `link:` was repointed,
  the backend restarted, and the watchdog and guard scripts needed no change because they derive the
  checkout from their own path. Verified after the move: 12/12 health parts ready, a watchdog tick logs
  `ok` with exit 0, and a fresh inbox ticket ran end to end and answered `搬家后链路通过`.

### Added — the verification discipline ships in the defaults

The operator discipline was previously held only in this machine's panel prompt revisions, so a
fresh install lost it silently and no test turned red. `docs/021` §6.3 measured the consequence:
the same acceptance ticket listed every command and output on a profile carrying the discipline,
and produced only "the five items each match" on a clean install.

It now ships in `prompts/team/communication.md`, `scope.md` and `delivery.md` (1,572 characters
per request, both roles): secret masking, "empty output means unverified", ticket-owned directory
and no `git add -A`, commit identity with DCO, evidence re-checkable after delivery, evidence
inside the delivered message rather than an internal report, and no weakening a check to go green.

Only the universal rules were shipped. The line that told workers to read `docs/agent-contract.md`
was **not** carried over - that file exists in neither this repository nor the monitored one, so as
a default it would send every installation's agents to read something that is not there. The copy
in this machine's profile was rewritten into a conditional lookup at prompt revision 5.

`model-surface`'s prompt budgets moved from 59,000/40,500 to 61,000/42,500 to pay for this. The
measured defaults before the discipline were 58,551 and 40,341, i.e. 449 and 159 characters of
headroom - the caps had no room for any rule set at all, which is why shipping one required raising
them rather than trimming text. The guard still applies to anything added after this, and the
numbers are recorded beside it.

### Known gap

- The evaluation budget was raised from 120 to 300 seconds. A multi-item write ticket's
  assessment exceeded 120 in a clean-room run: the judgement landed as `unavailable / timeout`,
  the task file was still archived, and no reply was written - which reads to an operator like a
  lost ticket. Bisected with a deliberately short ticket, which judged fine in 30 seconds, so the
  failure was the budget and not the new deployment mode.


## [0.2.0] — 2026-11-06

Released as **0.2.0** on 2026-11-06. This is a plugin release: the deliverable is the git tag, installed with
`dsh plugin add git+...#v0.2.0`. No desktop package was built for it, so the one-line installer still points at
the only published zip (0.1.0).

Work since 0.1.0 on the gaps that made the tool unusable for one person on one Windows machine: dispatching work
without a second GitHub account, running with no GitHub configuration at all, and surviving sign-out/reboot
without a Windows service.

### Added — Mode A: local inbox Source (`src/sources/inbox.ts`)

- A third Source kind, `inbox`, that watches a directory under `stateDir`. Dropping a `.md` file there is a direct
  request from the configured local actor and reaches the normal gate and Policy at `explicit` strength; the archive
  move into `done/` is the read cursor, Trigger ids are stable per file + mtime + content, and replies append
  idempotently to `done/<file>.reply.md`. Eval, Mandate, Ticket, worktree execution and delivery are unchanged
  upstream machinery.
- This exists because the GitHub Source deliberately discards events authored by the agent account itself
  (`sources/github.ts`, `sameName`), so "one account both dispatches and executes" can never fire. That rule is
  correct for teams and is left untouched — Mode A is a fork in the road, not a workaround: **Mode A** = one person,
  one account, local files; **Mode B** = the upstream two-account, notification-driven flow.
- Wiring: `tsdown` entry, package export, bundle insert **disabled by default**, profile enables
  `dsh-superagent-inbox`; registered in `WINDOWS-DELTA` §9 and the `docs/007` module/test tables.
- `tests/inbox.spec.ts` (12) covers translation, poll rounds with archiving, name collisions and retry, idempotent
  replies, scope and Policy defaults; the `bundle-patch` contract carries the new insert. Full suite: 1196 passed.

### Added — outer unattended layer (`scripts/`)

- `dsh-superagent-watchdog.ps1`: one tick, then exit, implementing the upstream `status` exit-code contract natively
  — `0` resolves any open alert, `1` self-heals through `restart --respect-stop` under a bounded consecutive-failure
  counter and then gives up and alerts instead of looping, `2`/`3` alert only when the error signature changed and
  never restart. State and dedup live under `%APPDATA%\Superagent\watchdog` (`last-state.json`, `alerts.log`,
  `watchdog.log` rotated at 1 MiB). The script always exits 0 so a scheduler cannot retry-loop it, and it never
  force-kills anything.
- `dsh-superagent-guard.ps1`: the logon loop — brings the service up once at sign-in, then runs one watchdog tick
  every 15 minutes. Three deliberate death paths: sign-out ends it (it is a session startup item), a `disabled`
  marker ends it at the next tick, and `dsh-superagent.cmd stop` writes the manual-stop marker that every tick
  honours through `--respect-stop`, so an intentional stop is never resurrected. A pid file keeps it single-instance.
- `install-guard-startup.cmd`: double-click installer that writes a hidden-window VBS starter into the operator's own
  Startup folder. No administrator rights, no Task Scheduler (registration is refused in the environment this was
  built in), no machine registry keys. Uninstall by deleting that VBS or dropping the `disabled` marker.

### Fixed

- A restart that exits non-zero is now re-probed after a 45 s grace window before it counts against the give-up
  budget. `restart` can return while the service is still booting; the old code recorded a spurious
  `restart-failed-1` with `health: null` for a backend that came up on the next tick.

### Changed — provenance and ownership

This repository is maintained independently and is no longer positioned as a downstream of someone else's fork.
The three sources are now named separately, and the split states what came from where:

- the official prototype remains the base, with its copyright, MIT notice and "not an official DeepSeek product"
  disclaimer intact — 92 of 111 `src/` files are still byte-identical to it, and attribution stays because the
  licence requires it, not as a courtesy;
- Check-mj's Windows port is the **starting point of the Windows layer**, not an upstream. `windows-app/`
  (Electron shell, installer, bundled tools, instance manager) and docs/011–docs/018 are that author's work,
  unchanged here; the inherited commits and the v0.1.0 release link are kept as history. The remote is renamed
  from `origin` to `reference`;
- designed in this repository: Mode A (the local inbox Source), the outer watchdog/guard layer, and the
  operator-side discipline injected into the team prompt sections.

`README`, `NOTICE`, `WINDOWS-DELTA`, the package metadata (`homepage`/`bugs`), the panel's About and overview
cards, the install script and the locale descriptions now all name `ReSerendipity/dsh-superagent` as the build.
Evidence rows that describe real events on Check-mj's playground (`docs/015`, `docs/017`, `docs/018`, the
end-to-end row in `WINDOWS-SETUP` §12.1) are left exactly as recorded — they report what happened, not who owns
what.

### Added — acceptance criteria and the Mode A write milestone

- `docs/022-acceptance-criteria.md`: every phase now has precondition → action →
  postcondition criteria, each postcondition requiring the command, a non-empty output and
  a content match, plus a standing rule that untested is never reported as passed. This
  closes a real hole: the first-ticket check had been cited as "Validation 1-9", a list that
  was never written down - the turn that should have carried it ended in an interruption with
  no assistant output, and a full capture of the conversation contains no `Phase N:`
  definitions. What actually ran was four disk assertions.
- Mode A write-path verified end-to-end (M1's read-only ticket was the first milestone; this
  is the second). A task file dropped into the inbox produced a worktree, a DCO-signed commit
  touching exactly one file, a pushed branch, an OPEN PR with `autoMergeRequest = null`, and a
  delivery reply - with no second GitHub account and no new code. `environmentOf()` iterates
  every enabled Source rather than the ticket's own, so the GitHub variables reach inbox
  tickets as soon as the GitHub Source is on; that is why this needed a run, not a feature.

### Added — `mode: local`: a deployment with no GitHub at all

- `mode: local` (default `github`) lets one operator run the whole thing with no repository, no `gh`
  CLI and no signed-in account. Setup stops demanding a deployment, the worker git config is written
  without the github.com credential helper, the SSH rewrites and the `gh` shim, and credential
  verification has nothing to compare so it does not spawn git. Workers commit with
  `superagent@localhost` because `user.useConfigOnly` needs an identity; nothing is pushed, so it never
  reaches GitHub.
- Delivery changes with it: `DSH_SUPERAGENT_DELIVERY` tells the worker what the installation can
  deliver, and `work.md` plus the team delivery section now say that in `local` the deliverable is a
  commit on the ticket branch and a report of the diff, with nothing pushed and no PR claimed.
- The mode is explicit rather than inferred. "Is the GitHub Source kind registered" looked like the
  right signal until the test fixtures showed a kind that has simply not registered yet - inferring
  would either demand a repository from local-only operators or silently downgrade installations that
  mean to poll GitHub.
- Verified end-to-end from a clean-room profile installed off the git source, write ticket
  included: setup reports no problem with an empty deployment and 11 health parts ready; a
  ticket committed `91d1ff7` on `agent/verify-local-commit-…` touching exactly `NOTES.md`,
  signed off with `superagent@localhost`, nothing pushed and no PR - against a base repository
  that has no remote at all, so "no push" holds by construction rather than by discipline.
  Two first-run traps found and documented: a profile made by `dsh plugin add` lacks the
  `@deepseek-ai/dsh-web-app` bundle, and its policy allow-list is empty, so inbox drops are
  archived as `ignore / not_a_member` with no reply at all.

## [0.1.0] — 2026-11-01

First publishable Windows adaptation.

### Added — desktop application (windows-app/)
- Portable Electron shell that starts the DeepSeek Harness backend itself, self-locating its install root, with
  bundled `git`, `gh` and PowerShell 7 under `tools/`, and an installer that copies the payload per user and creates
  Desktop and Start Menu shortcuts.
- Diagnostics instead of a blank window: preflight of the bundled tools, backend logs in `%APPDATA%\Superagent\app.log`,
  readable error screens, and automatic backend restart.
- Instance management: `--instance <name>` reads `config/instances.json`, so one window per context boundary, each
  with its own `stateDir`, settings and credentials; plus `instances.ps1` (list/add/remove/start/shortcut) and an
  in-app manager window (File → 实例…). An instance record may reuse another instance's signed-in `gh-config` once
  (`ghConfigFrom`), keeping credentials per instance.

### Added — panel
- A guide page (介绍) that explains what the panel is for, what each page does, the first four steps, usage notes and
  the two repositories, reachable from the overview's introduction block.
- Execution settings gained the control-loop and Router-shard options (interval, stall threshold, standing
  instruction, shard count), with the same values available through declarative settings.

### Added — mechanisms the upstream prototype lacks (opt-in)
- Watchdog depth: cross-tick diffing so a healthy instance is not woken, stall detection for Tickets that look busy
  but are not moving, and a standing-instruction channel sent with every digest.
- Router sharding (article §2.1): stable Thread placement, shard Sessions created on first delivery, visible in health;
  off by default, verified against a real cross-account GitHub event.

### Changed
- The bundle is now installed from this repository's git source, so the plugin page's 代码来源 names a repository
  instead of a local path; `lib/` is committed so a git install needs no build.
- The product line is now stated as **DeepSeek 团队最新的 SuperAgent 在 DSH 工具里的 Windows 深度适配版** ("the Windows deep adaptation of the DeepSeek team's latest SuperAgent for the DSH tool") in the README banner,
  the plugin page description, `package.json`, the desktop About dialog and the repository About; the desktop
  package was rebuilt so the installed About dialog matches.
- Attribution is explicit in README, `NOTICE`, `LICENSE` and the plugin page's locale description: upstream is the
  official DeepSeek prototype (MIT, © 2026 DeepSeek Harness Team), and this adaptation deletes its own version of a
  mechanism once upstream ships one.
### Changed

- The product description was rewritten everywhere it is read (repository About, plugin page metadata, README
  positioning, package description): it no longer reads as "watches one repository" but covers the whole chain —
  event sources (GitHub issues/PRs/comments/CI and optional Feishu), two-level judgement, isolated executions with
  replies, the panel, multi-instance, the Watchdog control loop and Router sharding, plus the desktop install and
  self-recovery story.


### Fixed
- The installer no longer hangs when the application is running (it refuses, and robocopy retries are bounded).
- GitHub polling, source state and per-instance credentials are isolated per instance.

### Fixed in the second pass (before announcement)
- The installer no longer breaks on an install root containing a space (a user name such as `John Doe` was enough):
  the copy is quoted and verified, and the installer fails loudly instead of writing only `paths.json`.
- A backend left over from a window that was closed while it ran used to keep the state lock, so the next launch died
  with "Lock file is already being held" and the panel never connected. The shell now clears orphan backends of its own
  instance before starting, and the startup-failure page offers 重新启动后端.
- The backend token is no longer written to `app.log` (only the origin is), and an `unhandledRejection` handler keeps a
  rejected promise from disappearing.
- The panel header and sidebar entry read DSH-Superagent everywhere (the shell title, the About dialog and the plugin
  page already did).

### Added in the second pass
- `pnpm release:check` / `scripts/release-check.ps1`: the release rehearsal in one command — clean tree and pushed
  branch, attribution in every place, a changelog section, typecheck/build/tests, and the published release's asset
  digest matching the checksum the one-line installer verifies.
- `tests/portability.spec.ts` and `tests/release-invariants.spec.ts`: no tracked file may name the development machine,
  and attribution, the changelog, the package id and the absence of credential shapes are locked by tests.
- The panel's guide page explains the four stages plus Settings, links both repositories and the delta file, and carries
  the first four steps and three usage notes.
- `docs/019` turned into a recording runbook (pre-flight, shot-by-shot table, file conventions, self-check, fallbacks),
  and `docs/020` is the release checklist with a publisher command sequence.

### Known limitations
- Compute/state separation (article §5) is not implemented; a stopped process stays stopped, so an external
  scheduled check is still the outermost guard.
- Async subagent calls come from DeepSeek Harness itself; this adaptation ships no duplicate.
- A new instance needs its own agent sign-in once (or `ghConfigFrom`).

[0.1.0]: https://github.com/Check-mj/dsh-superagent-windows/releases/tag/v0.1.0

[0.2.0]: https://github.com/ReSerendipity/dsh-superagent/tree/v0.2.0
