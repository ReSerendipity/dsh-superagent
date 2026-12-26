import { _ as threadKey, f as liveTicket, i as fill, n as sourceContext, r as checkedImText, s as key, t as health } from "./host-2ml5LlVk.js";
import { c as object, d as string, h as url, i as boolean, m as unknown, n as _enum, o as looseObject, r as array, s as number } from "./schemas-CEZ6apmJ.js";
import { accessSync, constants, realpathSync, statSync } from "node:fs";
import { basename, delimiter, dirname, extname, isAbsolute, join, resolve } from "node:path";
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, stat, unlink, writeFile } from "node:fs/promises";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { homedir } from "node:os";
import s from "@deepseek-ai/schemastery";
import { createInterface } from "node:readline";
import { setTimeout as setTimeout$1 } from "node:timers/promises";
// src/limits.ts
/** Validation bounds shared between host schemas and management panel forms. */
const LIMITS = {
	ruleName: 100,
	ruleInstruction: 2e3,
	evalTimeoutSeconds: {
		min: 30,
		max: 600
	},
	maxWorkers: {
		min: 1,
		max: 16
	},
	prepareCommand: 4e3,
	promptMaxChars: {
		min: 1e3,
		max: 1e6
	},
	admissionContextMaxPages: {
		min: 1,
		max: 100
	},
	admissionContextTimeoutMs: {
		min: 1,
		max: 9e4
	}
};
// src/setup.ts
/** Structured startup and configuration errors with the settings location where the operator can fix them. */
const SETUP_PROBLEMS = {
	foreignFile: ["deployment", "{file} was not written by dsh-superagent; move it, or choose another state directory."],
	gitTooOld: ["deployment", "git does not read the github.com credential configuration dsh-superagent writes; dsh-superagent needs git 2.32 or later."],
	multipleSourcesUnsupported: ["deployment", "This process serves one context boundary, but these GitHub Sources were configured: {sources}. Run one instance per repository (or per team sharing memory and credentials) instead of adding repositories here; see docs/011."],
	multiAccountUnsupported: ["deployment", "These GitHub Sources use different agent accounts: {accounts}. One process serves several repositories only when they share one account, until per-instance accounts land (docs/010-multi-source.md)."],
	environmentFailed: ["deployment", "Preparing the agent environment failed."],
	gitUnavailable: ["deployment", "git is unavailable; the local mode needs git 2.28 or later to commit tickets."],
	repositoryUnset: ["github", "The GitHub Source names no repository."],
	agentCliUnset: ["github", "The agent GitHub CLI is not set."],
	agentCliMissing: ["github", "The agent GitHub CLI was not found."],
	agentCliSignedOut: ["github", "The agent GitHub CLI cannot read its account."],
	agentCliNoAccount: ["github", "The agent GitHub CLI did not report a GitHub account."],
	repositoryUnreadable: ["github", "@{account} cannot read {repository}."],
	repositoryUnreported: ["github", "The agent GitHub CLI did not return {repository}."],
	repositoryReadOnly: ["github", "@{account} cannot push to {repository}."],
	feishuCliFailed: ["feishu", "The bot lark-cli does not work."],
	feishuNoApp: ["feishu", "auth status of the bot lark-cli did not report the app."],
	feishuBotNotReady: ["feishu", "The bot identity of app {app} is {status}; configure the app secret with lark-cli."],
	feishuUserIdentity: ["feishu", "The bot lark-cli allows user identities (strict mode {mode}); give the bot its own lark-cli configuration in strict mode bot, as docs/006-deployment.md describes."],
	feishuNoBot: ["feishu", "The Feishu bot API did not return the bot's open_id."]
};
/**
* Thrown by deployment and account verification checks when a required CLI, account, or repository check fails.
* `Setup` records it for the management overview, and the HTTP layer returns `problem` so the panel can localize it.
*/
var SetupError = class extends Error {
	code;
	values;
	place;
	constructor(code, values = {}) {
		const [place, text] = SETUP_PROBLEMS[code];
		const sentence = fill(text, values);
		super(values.output ? `${sentence}\n${values.output}` : sentence);
		this.code = code;
		this.values = values;
		this.place = place;
	}
	get problem() {
		return {
			place: this.place,
			code: this.code,
			values: this.values,
			detail: this.message
		};
	}
};
// src/infra/platform.ts
/**
* Platform decisions in one place. Windows is the only platform with batch shims, `cmd.exe`, and an explicit
* environment layer for setup probes; macOS and Linux share the POSIX path. Keeping the predicates here makes a
* platform difference reviewable without searching the whole source tree.
*/
const isWindows = process.platform === "win32";
/** Absolute paths are drive-qualified on Windows (`C:/...`, `C:\...`) and slash-rooted elsewhere; both schema layers share it. */
const ABSOLUTE_PATH = /^(?:[A-Za-z]:[\\/]|\/)/;
/** The separator between PATH entries (`;` on Windows, `:` elsewhere). */
const pathDelimiter = () => delimiter;
/** The filename a worker shim gets: `.cmd` on Windows, the bare name elsewhere. */
const shimName = (name) => isWindows ? `${name}.cmd` : name;
/** The complete text of a worker shim, including its platform-specific first line and ownership marker. */
const shimBody = (marker, body) => isWindows ? `@echo off\r\n@REM ${marker}\r\n${body}\r\n` : `#!/bin/sh\n${marker}\n${body}\n`;
/** The file mode a worker shim is written with. */
const shimMode = () => isWindows ? 420 : 493;
/** The command that runs an `executor.prepare` string on this platform. */
const commandShell = () => isWindows ? [
	"cmd.exe",
	"/d",
	"/s",
	"/c"
] : ["sh", "-c"];
/** True when `program` is a batch wrapper that Node must hand to cmd.exe instead of spawning directly. */
const isBatchWrapper = (program) => isWindows && /\.(cmd|bat)$/i.test(program);
/**
* The argv a runtime CLI is spawned with. A batch wrapper goes to `cmd.exe /d /c` with the program and its
* arguments kept as separate entries - Node then quotes each one for cmd - exactly how `runAsWorker` spawns
* one, so the polling, replying and git commands a validated wrapper serves behave like its setup probe.
*/
const runtimeArgv = (program, args) => isBatchWrapper(program) ? [
	"cmd.exe",
	"/d",
	"/c",
	program,
	...args
] : [program, ...args];
/**
* Builds a setup-probe invocation with a shim-free PATH, the agent's `GH_CONFIG_DIR`, and any Source-specific
* variables. POSIX has `env`, so those become argv prefixes; Windows has no `env` executable and needs an explicit
* environment object. `GH_CONFIG_DIR` is supplied on both platforms so the probe reads the agent account, never the
* operator's own.
*/
const probeEnv = (path, ghConfig, argv, extra = {}) => {
	const variables = {
		GH_CONFIG_DIR: ghConfig,
		...extra
	};
	if (!isWindows) return { argv: [
		"env",
		`PATH=${path}`,
		...Object.entries(variables).map(([name, value]) => `${name}=${value}`),
		...argv
	] };
	const pathVariable = Object.keys(process.env).find((name) => name.toUpperCase() === "PATH") ?? "PATH";
	return {
		argv: [...argv],
		env: {
			[pathVariable]: path,
			...variables
		}
	};
};
// src/infra/commands.ts
/** Subprocess wrapper for running gh, lark-cli, and git commands under the deployment's configured accounts. */
const exec = promisify(execFile);
const TIMEOUT_MS = 9e4;
/**
* Error thrown by Commands when a CLI invocation fails, capturing stderr diagnostics, API error codes, and exit status without echoing command arguments.
* Source channels and pollers inspect its code to distinguish deleted conversations from retryable failures.
*/
var CliError = class extends Error {
	code;
	exitCode;
	constructor(message, code, exitCode) {
		super(message);
		this.code = code;
		this.exitCode = exitCode;
	}
};
/** Extracts a sanitized error from a failed subprocess without echoing argv, which may contain message text. */
function commandError(error, program = "command") {
	if (error instanceof Error && error.name === "AbortError") return error;
	const exitCode = error && typeof error === "object" && "code" in error && typeof error.code === "number" ? error.code : void 0;
	if (error && typeof error === "object" && "stderr" in error && typeof error.stderr === "string") {
		const stderr = error.stderr.trim();
		let parsed;
		try {
			parsed = JSON.parse(stderr.slice(stderr.indexOf("{")));
		} catch {}
		const code = parsed?.error?.code;
		if (parsed?.error?.message) return new CliError(`${parsed.error.message}${code ? ` (${code})` : ""}`, code, exitCode);
		if (stderr) return new CliError(stderr.slice(0, 2e3), Number(/\bHTTP (\d{3})\b/.exec(stderr)?.[1]) || void 0, exitCode);
	}
	return new CliError(`${basename(program)} ${ended(error)}`, void 0, exitCode);
}
function ended(error) {
	const { killed, signal, code } = error ?? {};
	if (code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") return "printed more output than it may";
	if (killed && signal === "SIGTERM") return `timed out after ${TIMEOUT_MS / 1e3} s`;
	if (signal) return `was stopped by ${signal}`;
	if (typeof code === "number") return `exited with code ${code}`;
	return typeof code === "string" ? `could not run: ${code}` : "failed";
}
/** Parses array elements against a schema, skipping invalid items and incrementing `tally.skipped`. */
function validItems(item, list, tally) {
	const items = list.flatMap((value) => {
		const parsed = item.safeParse(value);
		return parsed.success ? [parsed.data] : [];
	});
	if (tally) tally.skipped += list.length - items.length;
	return items;
}
/** Rewrites Feishu error 232011 (bot not in chat) with remediation instructions. */
function membership(error) {
	if (!(error instanceof CliError) || error.code !== 232011) return error;
	return new CliError("The Feishu bot is not a member of the chat. Add the bot in the chat settings, then retry.", error.code, error.exitCode);
}
/**
* Executes gh, lark-cli, and git subprocesses with deployment account credentials, timeouts, and abort signals.
* Restricts GitHub API calls to the configured repository and translates CLI failures into CliError instances for Sources, MasterAssessor, Outbox, and Settings.
*/
var Commands = class Commands {
	resolved;
	environment;
	signal;
	/**
	* @param resolved - returns the resolved deployment setup, or throws while setup is still pending.
	* @param environment - variables overriding `process.env` for every command (such as isolated git settings).
	*/
	constructor(resolved, environment, signal) {
		this.resolved = resolved;
		this.environment = environment;
		this.signal = signal;
	}
	get deployment() {
		return this.resolved();
	}
	get repository() {
		return this.deployment.repository;
	}
	withSignal(signal) {
		return signal ? new Commands(this.resolved, this.environment, AbortSignal.any([this.signal, signal])) : this;
	}
	async run(program, args, cwd) {
		try {
			const [shell, ...rest] = [...runtimeArgv(program, args)];
			const { stdout } = await exec(shell, rest, {
				cwd,
				signal: this.signal,
				timeout: TIMEOUT_MS,
				maxBuffer: 16777216,
				env: {
					...process.env,
					...this.environment,
					GH_PROMPT_DISABLED: "1",
					LARKSUITE_CLI_NO_UPDATE_NOTIFIER: "1",
					LARKSUITE_CLI_NO_SKILLS_NOTIFIER: "1"
				}
			});
			return stdout;
		} catch (error) {
			throw commandError(error, program);
		}
	}
	/** Runs the agent's GitHub CLI and parses its JSON output; callers should prefer `api`, which is restricted to the configured repository and validates output. */
	async gh(args) {
		return JSON.parse(await this.run(this.deployment.github.cli, args));
	}
	async api(schema, ...rest) {
		if (typeof schema === "string") return this.run(this.deployment.github.cli, [
			"api",
			this.path(schema),
			...rest
		]);
		const [path = "", ...flags] = rest;
		return schema.parse(await this.gh([
			"api",
			this.path(path),
			...flags
		]));
	}
	/** Fetches all pages of a GitHub API list within the configured repository, skipping items that fail schema validation. */
	async pages(item, path, tally) {
		return validItems(item, array(array(unknown())).parse(await this.gh([
			"api",
			this.path(path),
			"--paginate",
			"--slurp"
		])).flat(), tally);
	}
	path(path) {
		if (/^\/|^[a-z]+:|(^|\/)\.\.?(\/|\?|$)/i.test(path)) throw new Error("GitHub calls are restricted to the configured repository");
		return path ? `repos/${this.repository}/${path}` : `repos/${this.repository}`;
	}
	/**
	* Runs the Feishu bot's `lark-cli` and returns the JSON `data` payload.
	* @throws CliError with Feishu's error code on failure (rewriting 232011 when the bot is not in the chat).
	*/
	async lark(args, cwd) {
		const bot = this.deployment.feishu;
		if (!bot) throw new Error("The Feishu Source has no working bot CLI");
		const output = await this.run(bot.cli, [
			...args,
			"--as",
			"bot",
			"--format",
			"json"
		], cwd).catch((error) => {
			throw membership(error);
		});
		const result = JSON.parse(output);
		const code = result.error?.code;
		if (!result.ok) throw membership(new CliError(`${result.error?.message ?? "Feishu command failed"}${code ? ` (${code})` : ""}`, code));
		return result.data;
	}
	/** Runs `git` on PATH using the agent's isolated git environment and credential helper. */
	async git(args, cwd) {
		return this.run("git", args, cwd);
	}
};
// src/infra/environment.ts
/**
* Process environment and CLI shims that bind git, gh, and lark-cli to the deployment's accounts and block disallowed commands.
* Variables read by workers avoid `KEY|PASSWORD|SECRET|TOKEN` in their names because DSH strips credential-shaped variables from child environments.
* Provides default-path guardrails rather than an OS-level security boundary, as workers run under the operator's OS user.
*/
const MARKER = "# Written by dsh-superagent on every start; edits are lost.";
/**
* Some networks drop github.com:443 while ssh.github.com:443 stays reachable, which would make every worker
* `git fetch` fail even though the GitHub API (api.github.com) works. Setting SUPERAGENT_GIT_SSH=1 rewrites the
* github.com HTTPS URLs worker git uses to SSH, so the transport can follow the network without touching accounts.
*/
const sshTransport = () => process.env.SUPERAGENT_GIT_SSH === "1";
/** Markers of files written under the project's earlier names (`dsh-tag`, `dsh-go`, `dsh-freelancer`), which `dsh-superagent` owns and replaces too. */
const LEGACY_MARKERS = [
	"dsh-tag",
	"dsh-go",
	"dsh-freelancer"
].map((name) => `# Written by ${name} on every start; edits are lost.`);
/** Commands workers need, which `blockedCommands` cannot block: the shims and git. */
const WORKER_COMMANDS = [
	"gh",
	"git",
	"lark-cli"
];
const workerBin = (stateDir) => join(stateDir, "worker-bin");
const workerGitConfig = (stateDir) => join(stateDir, "worker-gitconfig");
/**
* The agent's own GitHub CLI configuration directory. Every platform selects the agent account through
* `GH_CONFIG_DIR`; a wrapper script is optional and remains useful for running the CLI by hand.
*/
const agentGhConfig = (stateDir) => join(stateDir, "gh-config");
const shellQuote = (value) => `'${value.replaceAll("'", "'\\''")}'`;
const gitQuote = (value) => `"${value.replace(/[\\"]/g, (char) => `\\${char}`)}"`;
/** Quotes a literal for a batch `echo` line, which cmd re-parses; the message must not depend on a schema's charset. */
const batchQuote = (message) => message.replaceAll("^", "^^").replaceAll("%", "%%").replaceAll("&", "^&").replaceAll("|", "^|").replaceAll("<", "^<").replaceAll(">", "^>");
const credentialHelper = (cli) => `!${shellQuote(cli)} auth git-credential`;
function sameDirectory(a, b) {
	const real = (path) => {
		try {
			return realpathSync(path);
		} catch {
			return resolve(path);
		}
	};
	return real(a) === real(b);
}
function withoutDirectory(path, dir) {
	return path.split(pathDelimiter()).filter((entry) => !sameDirectory(entry, dir)).join(pathDelimiter());
}
/**
* The variables that tell git which repository, work tree and index to act on. A host started inside git, such as by
* `git rebase --exec`, passes them on, and a git started below it would act on that repository. GIT_CEILING_DIRECTORIES is
* kept: it names no repository, and it stops git's search for one where the operator chose.
*/
const GIT_LOCATION = [
	"GIT_DIR",
	"GIT_WORK_TREE",
	"GIT_INDEX_FILE",
	"GIT_PREFIX",
	"GIT_COMMON_DIR",
	"GIT_OBJECT_DIRECTORY",
	"GIT_ALTERNATE_OBJECT_DIRECTORIES",
	"GIT_NAMESPACE"
];
/**
* Returns environment variable overrides that strip ambient GitHub tokens, interactive prompts, the repository the host's own
* environment may name, and operator git identity/config overrides.
*/
function agentVariables(stateDir) {
	return {
		GH_TOKEN: void 0,
		GITHUB_TOKEN: void 0,
		GH_CONFIG_DIR: agentGhConfig(stateDir),
		...Object.fromEntries(GIT_LOCATION.map((name) => [name, void 0])),
		GIT_CONFIG_GLOBAL: workerGitConfig(stateDir),
		GIT_CONFIG_NOSYSTEM: "1",
		GIT_CONFIG_COUNT: void 0,
		GIT_CONFIG_PARAMETERS: void 0,
		GIT_ASKPASS: "",
		SSH_ASKPASS: void 0,
		GIT_TERMINAL_PROMPT: "0",
		GIT_AUTHOR_NAME: void 0,
		GIT_COMMITTER_NAME: void 0,
		GIT_AUTHOR_EMAIL: void 0,
		GIT_COMMITTER_EMAIL: void 0
	};
}
/** True when a regular file starts with the dsh-superagent marker in its first two lines; a symbolic link, directory, or other non-regular file never counts as written by dsh-superagent. */
async function written(file) {
	if (!(await lstat(file)).isFile()) return false;
	const head = (await readFile(file, "utf8")).split(/\r?\n/, 2).map((line) => line.replace(/^@rem\s+/i, ""));
	return [MARKER, ...LEGACY_MARKERS].some((marker) => head.includes(marker));
}
async function own(file, text, mode = 420) {
	let foreign = false;
	try {
		foreign = !await written(file);
	} catch {}
	if (foreign) throw new SetupError("foreignFile", { file });
	const temporary = `${file}.${process.pid}.tmp`;
	await writeFile(temporary, text, { mode });
	await rename(temporary, file);
}
/**
* Atomically writes worker CLI shims and the isolated git configuration file into the state directory, refusing to overwrite foreign files.
* Each shim strips the shim directory from PATH before exec so wrapper scripts resolving `gh` or `lark-cli` by name reach the real binary.
*/
async function writeEnvironment(deployment, blockedCommands) {
	const { stateDir, repository, github, feishu } = deployment;
	const dir = workerBin(stateDir);
	await mkdir(dir, { recursive: true });
	await mkdir(agentGhConfig(stateDir), { recursive: true });
	const before = [];
	for (const name of await readdir(dir)) {
		if (/^\..+\.\d+\.tmp$/.test(name)) {
			await unlink(join(dir, name)).catch(() => {});
			continue;
		}
		before.push(name);
		const file = join(dir, name);
		if (!await written(file)) throw new SetupError("foreignFile", { file });
	}
	const kept = /* @__PURE__ */ new Set();
	const shim = async (name, body) => {
		const entry = shimName(name);
		const temporary = join(dir, `.${name}.${process.pid}.tmp`);
		try {
			await writeFile(temporary, shimBody(MARKER, body), { mode: shimMode() });
			await rename(temporary, join(dir, entry));
		} catch (error) {
			await unlink(temporary).catch(() => {});
			throw error;
		}
		kept.add(entry);
	};
	const withoutShims = [
		`self=${shellQuote(dir)}`,
		"rest=",
		"IFS=:",
		"set -f",
		"for entry in $PATH; do [ \"$entry\" = \"$self\" ] || rest=\"${rest:+$rest:}$entry\"; done",
		"set +f",
		"unset IFS",
		"PATH=$rest",
		"export PATH"
	].join("\n");
	const withoutShimsWindows = [
		"set \"_SELF=%~dp0\"",
		"if \"%_SELF:~-1%\"==\"\\\" set \"_SELF=%_SELF:~0,-1%\"",
		"setlocal EnableDelayedExpansion",
		"set \"_NEW=\"",
		"for %%P in (\"!PATH:;=\" \"!\") do if /I not \"%%~P\"==\"!_SELF!\" set \"_NEW=!_NEW!;%%~P\"",
		"endlocal & set \"PATH=%_NEW:~1%\""
	].join("\r\n");
	const run = (program) => isWindows ? `${withoutShimsWindows}\r\n"${program}" %*\r\nexit /b %ERRORLEVEL%` : `${withoutShims}\nexec ${shellQuote(program)} "$@"`;
	const fail = (message) => isWindows ? `>&2 echo ${batchQuote(message)}\r\nexit /b 1` : `echo ${shellQuote(message)} >&2\nexit 1`;
	if (github.cli) await shim("gh", run(github.cli));
	await shim("lark-cli", feishu ? run(feishu.cli) : fail("lark-cli is unavailable: this installation has no Feishu bot."));
	for (const name of new Set(blockedCommands.filter((name) => !WORKER_COMMANDS.includes(name)))) await shim(name, fail(github.login ? `${name} is blocked in this installation; use gh, which acts as ${github.login}.` : `${name} is blocked in this installation.`));
	for (const name of before) if (!kept.has(name)) await unlink(join(dir, name));
	await own(workerGitConfig(stateDir), [
		MARKER,
		"[user]",
		"	useConfigOnly = true",
		"[credential]",
		"	helper =",
		...github.cli ? [
			"[credential \"https://github.com\"]",
			`\thelper = ${gitQuote(credentialHelper(github.cli))}`,
			"[url \"https://github.com/\"]",
			"	insteadOf = git@github.com:",
			"	insteadOf = ssh://git@github.com/",
			...sshTransport() ? ["[url \"ssh://git@github.com/\"]", "	insteadOf = https://github.com/"] : []
		] : [],
		"[filter \"lfs\"]",
		"	clean = git-lfs clean -- %f",
		"	smudge = git-lfs smudge -- %f",
		"	process = git-lfs filter-process",
		"	required = true"
	].join("\n") + "\n");
}
/** Applies environment overrides and prepends worker shims to `process.env.PATH`, returning a restore callback. */
function applyEnvironment(variables, stateDir, path) {
	const values = {
		...variables,
		PATH: [workerBin(stateDir), path].join(pathDelimiter())
	};
	const previous = Object.fromEntries(Object.keys(values).map((name) => [name, process.env[name]]));
	const apply = (env) => {
		for (const [name, value] of Object.entries(env)) if (value === void 0) delete process.env[name];
		else process.env[name] = value;
	};
	apply(values);
	return () => {
		apply(previous);
	};
}
/** Spawns a command through the DSH subprocess runtime, which strips credential-shaped environment variables. */
async function runAsWorker(subprocess, argv, cwd, signal, env, requireCompleteOutput = false) {
	const spawnArgv = runtimeArgv(argv[0] ?? "", argv.slice(1));
	const handle = subprocess.spawn({
		argv: spawnArgv,
		cwd,
		graceMs: 2e3,
		signal,
		...env ? { env } : {},
		stdio: {
			stdin: "ignore",
			stdout: { maxBytes: 1 << 20 },
			stderr: { maxBytes: 65536 }
		}
	});
	const { exitCode } = await handle.done;
	const read = (reader) => {
		const result = reader?.readFrom(0);
		if (requireCompleteOutput && result?.lossy) throw new Error("Worker command output exceeded its capture limit; verification is incomplete");
		return result?.text ?? "";
	};
	if (exitCode === 0) return read(handle.collected.stdout);
	const ended = exitCode === null ? "was stopped before it finished" : `exited with ${exitCode}`;
	throw new CliError(read(handle.collected.stderr).trim() || `${basename(argv[0] ?? "command")} ${ended}`, void 0, exitCode ?? void 0);
}
/** Verifies that worker git invocations resolve the deployment's GitHub credential helper. */
async function verifyEnvironment(deployment, subprocess, signal) {
	const { github, stateDir } = deployment;
	if (!github.cli) return;
	if ((await runAsWorker(subprocess, [
		"git",
		"config",
		"-z",
		"--show-origin",
		"--get-all",
		"credential.https://github.com.helper"
	], stateDir, AbortSignal.any([signal, AbortSignal.timeout(6e4)])).catch(() => "")).split("\0").join("\0") !== [
		`file:${workerGitConfig(stateDir)}`,
		credentialHelper(github.cli),
		""
	].join("\0")) throw new SetupError("gitTooOld");
}
/**
* Verifies that a ticket directory's local or worktree git config defines no custom `credential.*`, `http.*` or
* `url.*.insteadOf` keys, which the agent's git would read from the repository's own config and act on: an
* `http.<url>.sslVerify = false` lets a man-in-the-middle take the credential helper's token, and an insteadOf
* rewrite can move github.com traffic to any host.
*/
async function verifyDirectory(directory, subprocess, signal) {
	const scoped = (await runAsWorker(subprocess, [
		"git",
		"config",
		"-z",
		"--show-scope",
		"--get-regexp",
		"^(credential\\..*|http\\..*|url\\..*insteadOf)$"
	], directory, AbortSignal.any([signal, AbortSignal.timeout(6e4)])).catch((error) => {
		if (error instanceof CliError && error.exitCode === 1) return "";
		throw error;
	})).split("\0");
	const local = scoped.flatMap((scope, index) => index % 2 === 0 && (scope === "local" || scope === "worktree") ? [scoped[index + 1].split("\n")[0]] : []);
	if (local.length) throw new Error(`The git configuration of the repository in ${directory} sets ${local.join(", ")}, which the agent's git would also read; remove them.`);
}
// src/sources/feishu-image.ts
/** Downloads Feishu message images and commits them as model-visible attachments during assessment. */
/** Extracts Feishu image keys from message text so keys remain paired with the originating message; arbitrary remote IDs are not accepted. */
function admissionImageKeys(text) {
	return [...new Set(text.match(/\bimg_[a-zA-Z0-9_-]+\b/g) ?? [])];
}
async function readAdmissionImage(agent, commands, ref, text, imageKey, stateDir, signal) {
	if (!admissionImageKeys(text).includes(imageKey)) throw new Error("Choose an image key from this source message");
	const messageId = string().regex(/^om_[a-zA-Z0-9_-]+$/).parse(ref.messageId);
	const attachments = agent.ctx.get("attachments");
	if (!attachments) throw new Error("Image reading is unavailable: no attachment service is mounted");
	const route = agent.session.requestHeader()?.config;
	const provider = route?.provider ?? agent.options.provider;
	const model = route?.model ?? agent.options.model;
	const llm = agent.ctx.get("llm");
	if (!llm || !provider || !model) throw new Error("Image reading is unavailable: the current model route is unresolved");
	if (!(await llm.resolveModelInfo(provider, model, signal)).inputModalities?.includes("image")) throw new Error(`Model ${model} does not support image input; the image has not been inspected`);
	signal.throwIfAborted();
	const directory = await mkdtemp(join(stateDir, "admission-image-"));
	try {
		const result = object({ saved_path: string() }).parse(await commands.withSignal(signal).lark([
			"im",
			"+messages-resources-download",
			"--message-id",
			messageId,
			"--file-key",
			imageKey,
			"--type",
			"image",
			"--output",
			"./image"
		], directory));
		const path = await realpath(result.saved_path);
		if (dirname(path) !== await realpath(directory)) throw new Error("Image download returned a path outside its temporary directory");
		const mediaType = {
			".png": "image/png",
			".jpg": "image/jpeg",
			".jpeg": "image/jpeg",
			".webp": "image/webp",
			".gif": "image/gif"
		}[extname(path).toLowerCase()];
		if (!mediaType) throw new Error("The downloaded resource is not a supported PNG/JPEG/WebP/GIF image");
		const file = await stat(path);
		if (!file.isFile() || file.size > Math.min(attachments.imageLimits.maxImageBytes, attachments.imageLimits.maxMessageImageBytes)) throw new Error("The image exceeds the deployment byte limit or is not a regular file");
		const data = await readFile(path, { signal });
		signal.throwIfAborted();
		const image = await attachments.saveImage({
			data,
			mediaType,
			name: `${imageKey}${extname(path)}`
		});
		signal.throwIfAborted();
		return {
			source_message_id: messageId,
			image_key: imageKey,
			image
		};
	} finally {
		await rm(directory, {
			recursive: true,
			force: true
		});
	}
}
// src/sources/feishu-trigger.ts
/** Normalizes Feishu live events, chat history items, and topic replies into domain Triggers. */
const SOURCE = "feishu";
/** Constructs a Feishu reply channel address; records `direct` explicitly because both group and direct chat IDs start with `oc_`. */
const feishuChannel = (chatId, messageId, direct = false) => ({
	source: SOURCE,
	thread: `feishu:${chatId}`,
	address: {
		chatId,
		messageId,
		...direct ? { direct: "true" } : {}
	}
});
/** A message as the live event consumer prints it; the history and topic-page paths normalize what they read into this shape. */
const EventSchema = object({
	message_id: string(),
	chat_id: string(),
	chat_type: _enum(["p2p", "group"]),
	sender_id: string(),
	sender_type: _enum(["user", "bot"]),
	content: string(),
	create_time: string(),
	mentions: array(object({
		id: string(),
		key: string().optional(),
		name: string().optional()
	})).default([]),
	root_id: string().optional(),
	parent_id: string().optional(),
	thread_id: string().optional(),
	message_app_link: url().optional()
});
const feishuThreadId = (chatId, rootId, messageId) => `${chatId}:${rootId ?? messageId}`;
/** Deterministic trigger ID for a Feishu message; every read path for this message produces the same ID. */
const feishuTriggerId = (messageId) => key("feishu", messageId);
const withMentionNames = (text, mentions) => mentions.reduce((result, mention) => mention.key && mention.name ? result.replaceAll(mention.key, `@${mention.name}`) : result, text);
/**
* Parses a Feishu message timestamp into an ISO-8601 string: live events and the history API return epoch milliseconds as a
* string, whereas topic/thread pages return a local timestamp string such as `2026-09-11 12:00`, read in the host's own
* time zone - the zone the topic page rendered it in for this machine. Epoch values are exact everywhere; only the
* topic-page string carries the zone ambiguity, and no client-side signal can resolve it.
*/
function feishuTime(value) {
	const time = /^\d+$/.test(value) ? Number(value) : Date.parse(value);
	if (!Number.isFinite(time)) throw new Error(`Unreadable Feishu message time: ${value}`);
	return new Date(time).toISOString();
}
/** Converts a normalized Feishu event into a Trigger, returning undefined for messages sent by the bot itself. */
function feishuTrigger(input, botId, botAppId) {
	const event = EventSchema.parse(input);
	if (event.sender_id === botId || event.sender_id === botAppId) return;
	const direct = event.chat_type === "p2p";
	const mentioned = event.mentions.some((mention) => mention.id === botId || mention.id === botAppId);
	const thread = feishuThreadId(event.chat_id, event.root_id, event.message_id);
	return {
		id: feishuTriggerId(event.message_id),
		source: SOURCE,
		threads: [{
			source: SOURCE,
			id: thread
		}],
		actor: {
			source: SOURCE,
			id: event.sender_id
		},
		human: event.sender_type === "user",
		...direct ? { addressed: "direct" } : mentioned ? { addressed: "mention" } : {},
		at: feishuTime(event.create_time),
		text: withMentionNames(event.content, event.mentions),
		channel: feishuChannel(event.chat_id, event.message_id, direct),
		...event.message_app_link ? { url: event.message_app_link } : {},
		meta: {
			chatId: event.chat_id,
			messageId: event.message_id,
			direct,
			mentioned,
			...event.root_id ? { rootId: event.root_id } : {},
			...event.parent_id ? { parentId: event.parent_id } : {},
			...event.thread_id ? { threadId: event.thread_id } : {}
		}
	};
}
function feishuRef(trigger) {
	const meta = trigger.meta;
	if (trigger.source !== "feishu" || !meta.chatId || !meta.messageId) return void 0;
	return {
		triggerId: trigger.id,
		chatId: meta.chatId,
		messageId: meta.messageId,
		at: trigger.at
	};
}
/** A message from the history API; a deleted message may have no body/content. */
const HistoricalMessageSchema = looseObject({
	message_id: string(),
	chat_id: string(),
	create_time: string(),
	root_id: string().optional(),
	parent_id: string().optional(),
	thread_id: string().optional(),
	deleted: boolean().optional(),
	message_app_link: string().optional(),
	sender: looseObject({
		id: string().default(""),
		sender_type: string()
	}),
	body: looseObject({ content: string() }).optional(),
	mentions: array(looseObject({
		id: string(),
		key: string().optional(),
		name: string().optional()
	})).optional()
});
/** One page of the history API; items are validated individually so an unreadable item is skipped alone. */
const HistoryPageSchema = looseObject({
	items: array(unknown()).default([]),
	has_more: boolean().default(false),
	page_token: string().optional()
});
function historyText(message) {
	let content;
	try {
		content = JSON.parse(message.body?.content ?? "");
	} catch {
		content = message.body?.content ?? "";
	}
	const plain = content && typeof content === "object" && "text" in content && typeof content.text === "string" ? content.text : void 0;
	return typeof content === "string" ? content : plain ?? JSON.stringify(content);
}
function historyEvent(message, chatId, direct) {
	return {
		message_id: message.message_id,
		chat_id: chatId,
		chat_type: direct ? "p2p" : "group",
		create_time: message.create_time,
		sender_id: message.sender.id,
		sender_type: message.sender.sender_type === "user" ? "user" : "bot",
		content: historyText(message),
		mentions: message.mentions ?? [],
		root_id: message.root_id,
		parent_id: message.parent_id,
		thread_id: message.thread_id,
		message_app_link: message.message_app_link
	};
}
/**
* Adapts a topic-page message into the live-event schema, falling back to `root` when Feishu omits `root_id` on replies;
* an app's message carries its bot's `open_bot_id`, and a deleted message may have no content.
*/
function topicEvent(message, chatId, direct, root) {
	return {
		message_id: message.message_id,
		chat_id: chatId,
		chat_type: direct ? "p2p" : "group",
		create_time: message.create_time,
		sender_id: message.sender.open_bot_id ?? message.sender.id,
		sender_type: message.sender.sender_type === "user" ? "user" : "bot",
		content: message.content ?? "",
		mentions: message.mentions ?? [],
		parent_id: message.parent_id,
		thread_id: message.thread_id,
		root_id: message.root_id ?? (message.message_id === root ? void 0 : root),
		message_app_link: message.message_app_link
	};
}
// src/sources/feishu-read.ts
/** Trigger-scoped Feishu context reader; retrieved messages are returned for model inspection without entering intake. */
const messageId = string().regex(/^om_[a-zA-Z0-9_-]+$/);
const sourceSchema = object({
	message_id: messageId,
	chat_id: string(),
	root_id: messageId.optional(),
	parent_id: messageId.optional(),
	thread_id: string().regex(/^omt?_[a-zA-Z0-9_-]+$/).optional(),
	deleted: boolean().optional()
});
const messageSchema = object({
	message_id: messageId,
	chat_id: string(),
	content: string().optional(),
	msg_type: string(),
	sender: object({
		id: string(),
		name: string().optional(),
		open_bot_id: string().optional(),
		sender_type: string()
	}),
	create_time: string(),
	update_time: string().optional(),
	updated: boolean().optional(),
	deleted: boolean().optional(),
	mentions: array(object({
		id: string(),
		name: string().optional(),
		key: string().optional()
	})).optional(),
	message_app_link: string().optional(),
	thread_id: string().optional(),
	root_id: string().optional(),
	parent_id: string().optional()
});
/** A topic page; messages are validated individually so an unreadable item is skipped alone and counted. */
const threadSchema = object({
	messages: array(unknown()),
	has_more: boolean(),
	page_token: string().optional(),
	thread_id: string()
});
/** Reads the CLI-provided AppLink for the source message alone, without retaining expanded thread content. */
async function readFeishuLink(commands, ref) {
	const id = messageId.parse(ref.messageId);
	const message = object({ messages: array(object({
		message_id: messageId,
		chat_id: string(),
		message_app_link: url().optional(),
		deleted: boolean().optional()
	})) }).parse(await commands.lark([
		"im",
		"+messages-mget",
		"--message-ids",
		id,
		"--no-reactions"
	])).messages.find((item) => item.message_id === id);
	if (!message || message.deleted || message.chat_id !== ref.chatId || !message.message_app_link) throw new Error("Source message link unavailable");
	return message.message_app_link;
}
/** Resource references are anchored to an accepted trigger instead of arbitrary chat or message IDs. */
function feishuReferences(ref) {
	const read = (section) => `feishu/${ref.triggerId}/${section}`;
	return {
		skill: "dsh-superagent-feishu",
		message: read("message"),
		root: read("root"),
		parent: read("parent"),
		thread: read("thread"),
		around: read("around")
	};
}
/** Validates a model-supplied resource string before any network request; only `thread` and `around` take pagination cursors. */
function feishuResource(resource) {
	const match = /^feishu\/([^/]+)\/(message|root|parent|thread|around)(?:\/([^/]+))?$/.exec(resource);
	if (!match || match[3] && match[2] !== "thread" && match[2] !== "around") throw new Error("Use feishu/<trigger-id>/message, /root, /parent, /thread or /around; follow returned next_resource for another page");
	return {
		triggerId: match[1],
		section: match[2],
		cursor: match[3] ? decodeURIComponent(match[3]) : void 0
	};
}
async function sourceOf(commands, ref) {
	const id = messageId.parse(ref.messageId);
	const params = JSON.stringify({ message_ids: [id] });
	const listed = await commands.lark([
		"api",
		"GET",
		"/open-apis/im/v1/messages/mget",
		"--params",
		params
	]);
	const source = object({ items: array(sourceSchema) }).parse(listed).items.find((message) => message.message_id === id);
	if (!source || source.deleted) throw new Error("The source Feishu message is unavailable or deleted; retained trigger text is still readable");
	if (source.chat_id !== ref.chatId) throw new Error("Feishu source chat does not match the accepted trigger");
	return source;
}
/** Fetches one message or a bounded topic page of a Trigger's source message with explicit pagination continuation. */
async function readFeishu(commands, ref, resource, pageSize, order = "asc") {
	const request = feishuResource(resource);
	if (request.triggerId !== ref.triggerId) throw new Error("A Feishu source trigger is required");
	if (request.section === "around") throw new Error("The chat around a message is read with feishuRead");
	const source = await sourceOf(commands, ref);
	if (request.section === "thread") {
		if (!source.thread_id) return {
			status: "no_thread",
			messages: [],
			next_resource: null
		};
		const args = [
			"im",
			"+threads-messages-list",
			"--thread",
			source.thread_id,
			"--order",
			order,
			"--page-size",
			String(pageSize),
			"--no-reactions"
		];
		if (request.cursor) args.push("--page-token", request.cursor);
		const result = threadSchema.parse(await commands.lark(args));
		const tally = { skipped: 0 };
		const messages = validItems(messageSchema, result.messages, tally);
		const outside = messages.some((message) => message.chat_id !== source.chat_id || message.thread_id && message.thread_id !== source.thread_id);
		if (result.thread_id !== source.thread_id || outside) throw new Error("Feishu returned messages outside the source thread");
		if (result.has_more && (!result.page_token || result.page_token === request.cursor)) throw new Error("Feishu thread pagination did not advance; history is incomplete");
		return {
			status: "available",
			thread_id: result.thread_id,
			messages,
			...tally.skipped ? { skipped: tally.skipped } : {},
			next_resource: result.has_more ? `feishu/${ref.triggerId}/thread/${encodeURIComponent(result.page_token)}` : null
		};
	}
	const target = request.section === "root" ? source.root_id : request.section === "parent" ? source.parent_id : source.message_id;
	if (!target) return {
		status: `no_${request.section}`,
		message: null
	};
	const message = object({ messages: array(messageSchema) }).parse(await commands.lark([
		"im",
		"+messages-mget",
		"--message-ids",
		target,
		"--no-reactions"
	])).messages.find((message) => message.message_id === target);
	if (!message) throw new Error("The requested Feishu message is unavailable; do not infer its contents");
	if (message.chat_id !== source.chat_id) throw new Error("Feishu returned a message outside the source chat");
	return {
		status: message.deleted ? "deleted" : "available",
		message
	};
}
function isoTime(value) {
	try {
		return feishuTime(value);
	} catch {
		return value;
	}
}
function feishuView(message) {
	return {
		id: message.message_id,
		from: message.sender.name || message.sender.id,
		at: isoTime(message.create_time),
		text: message.deleted ? "" : withMentionNames(message.content ?? "", message.mentions ?? []),
		...message.sender.sender_type !== "user" ? { bot: true } : {},
		...message.deleted ? { deleted: true } : {},
		...message.parent_id ? { reply_to: message.parent_id } : {},
		...message.message_app_link ? { url: message.message_app_link } : {}
	};
}
/** Formats a chat history API message for model inspection; the history API identifies senders by `open_id` only. */
function historyView(message) {
	return {
		id: message.message_id,
		from: message.sender.id,
		at: isoTime(message.create_time),
		text: message.deleted ? "" : withMentionNames(historyText(message), message.mentions ?? []),
		...message.sender.sender_type !== "user" ? { bot: true } : {},
		...message.deleted ? { deleted: true } : {},
		...message.parent_id ? { reply_to: message.parent_id } : {},
		...message.message_app_link ? { url: message.message_app_link } : {}
	};
}
/** Reads chat messages surrounding `ref.at` (five before and five after on initial read, then pages of ten older messages). */
async function chatAround(commands, ref, cursor, before = 5, after = 5) {
	const time = Date.parse(ref.at ?? "");
	if (!Number.isFinite(time)) throw new Error("The source Feishu message has no time to read the chat around");
	const list = async (parameters) => {
		const params = JSON.stringify({
			container_id_type: "chat",
			container_id: ref.chatId,
			...parameters
		});
		const page = HistoryPageSchema.parse(await commands.lark([
			"api",
			"GET",
			"/open-apis/im/v1/messages",
			"--params",
			params
		]));
		return {
			...page,
			items: validItems(HistoricalMessageSchema, page.items).filter((item) => item.chat_id === ref.chatId)
		};
	};
	const earlier = await list({
		end_time: String(Math.ceil(time / 1e3)),
		sort_type: "ByCreateTimeDesc",
		page_size: cursor ? 10 : before + 1,
		...cursor ? { page_token: cursor } : {}
	});
	const later = cursor || !after ? [] : (await list({
		start_time: String(Math.floor(time / 1e3)),
		sort_type: "ByCreateTimeAsc",
		page_size: after + 1
	})).items;
	const seen = /* @__PURE__ */ new Set();
	return {
		status: "available",
		messages: [...earlier.items.reverse(), ...later].filter((item) => !seen.has(item.message_id) && seen.add(item.message_id)).map(historyView),
		next_resource: earlier.has_more && earlier.page_token && earlier.page_token !== cursor ? `feishu/${ref.triggerId}/around/${encodeURIComponent(earlier.page_token)}` : null
	};
}
async function feishuRead(commands, ref, resource, pageSize) {
	const request = feishuResource(resource);
	if (request.section === "around") {
		if (request.triggerId !== ref.triggerId) throw new Error("A Feishu source trigger is required");
		await sourceOf(commands, ref);
		return chatAround(commands, ref, request.cursor);
	}
	const result = await readFeishu(commands, ref, resource, pageSize);
	if ("messages" in result) return {
		...result,
		messages: result.messages.map(feishuView)
	};
	return {
		status: result.status,
		message: result.message ? feishuView(result.message) : null
	};
}
function sourceRef(trigger) {
	const ref = feishuRef(trigger);
	if (!ref) throw new Error("A Feishu source trigger is required");
	return ref;
}
const feishuThreadContext = {
	messageId: (trigger) => String(trigger.meta.messageId ?? ""),
	read: async (commands, trigger, part, cursor, config) => {
		const ref = sourceRef(trigger);
		const body = await feishuRead(commands, ref, `feishu/${trigger.id}/${part}${cursor ? "/" + encodeURIComponent(cursor) : ""}`, config.readPageSize);
		if (part === "thread" && body.status === "no_thread") {
			const around = await chatAround(commands, ref, void 0, 5, 0);
			return {
				messages: around.messages,
				body: {
					status: "chat_neighbours",
					messages: around.messages
				},
				status: "chat_neighbours"
			};
		}
		return {
			messages: "messages" in body ? body.messages : body.message ? [body.message] : [],
			next: "next_resource" in body && body.next_resource ? decodeURIComponent(body.next_resource.split("/").at(-1)) : void 0,
			body: { ...body },
			status: body.status
		};
	},
	images: admissionImageKeys,
	image: (agent, commands, trigger, message, key, stateDir, signal) => readAdmissionImage(agent, commands, {
		...sourceRef(trigger),
		messageId: message.id
	}, message.text, key, stateDir, signal)
};
// src/deployment.ts
/** Plugin configuration and startup verification for repository access and agent CLI identities. */
const reason = (error) => error instanceof Error ? error.message : String(error);
const absolute = (description) => s.string().pattern(ABSOLUTE_PATH).description(`${description} Absolute path.`);
/** Plugin configuration of the dsh-superagent entry. Volatile fields apply without a restart because dsh-superagent reads them on each use; changing `stateDir` remounts the plugin. */
const Config = s.object({
	stateDir: absolute("Directory for the database, locks, worker shims, the agent's git configuration and, by default, the ticket directories. Omitted, the plugin uses `<DSH home>/state/<profile>-superagent` (`state/superagent` for a profile named `superagent`)."),
	configPath: s.string().description("Path to a declarative settings file (JSON or YAML) applied at startup; omitted blocks keep the stored settings."),
	promptMaxChars: s.number().min(LIMITS.promptMaxChars.min).max(LIMITS.promptMaxChars.max).step(1).default(1e5).description("Largest saved prompt configuration, in characters.").volatile(),
	admissionContextMaxPages: s.number().min(LIMITS.admissionContextMaxPages.min).max(LIMITS.admissionContextMaxPages.max).step(1).default(10).description("Pages of thread context one assessment may read.").volatile(),
	admissionContextTimeoutMs: s.number().min(LIMITS.admissionContextTimeoutMs.min).max(LIMITS.admissionContextTimeoutMs.max).step(1).default(15e3).description("Time limit of one context read during an assessment, in milliseconds.").volatile(),
	mode: s.union([s.const("github"), s.const("local")]).default("local").description("Deprecated and ignored: local is the only delivery mode. Accepted so older profiles still start.")
});
const MOVED = {
	repository: "on the GitHub Source",
	branchPrefix: "in the prepare command of the Execution settings",
	github: "on the GitHub Source",
	feishu: "on the Feishu Source",
	author: "prompt text",
	repositoryPath: "in the prepare command of the Execution settings",
	worktreeRoot: "the ticket directory of the Execution settings",
	blockedCommands: "in the Execution settings",
	watchdogMinutes: "in the Execution settings (control loop)",
	watchdogStallMinutes: "in the Execution settings (control loop)",
	watchdogGuidance: "in the Execution settings (control loop)",
	routerShards: "in the Execution settings (Router shards)"
};
/**
* The state directory the plugin derives when the configuration names none: one per profile, so a second profile never
* contends for the first one's lock. Mirrors `@deepseek-ai/dsh-home-paths` (`DSH_HOME`, else `~/.dsh`) without taking the
* dependency for one path; a profile named `superagent` (and an unknown profile) keeps the historical `state/superagent`.
*/
function defaultStateDir(profileName) {
	const home = process.env.DSH_HOME || join(homedir(), ".dsh");
	return join(home, "state", !profileName || profileName === "superagent" ? "superagent" : `${profileName}-superagent`);
}
/** Read machine settings and reject unknown configuration keys (naming where deprecated keys moved). */
function machineOf(config, stateDir = defaultStateDir()) {
	const unknown = Object.keys(config).filter((key) => !(key in (Config.dict ?? {})));
	if (unknown.length) throw new Error(`dsh-superagent configuration has keys it does not use: ${unknown.map((key) => MOVED[key] ? `${key} (now ${MOVED[key]})` : key).join(", ")}; docs/006-deployment.md lists the keys`);
	const { stateDir: configured, configPath, promptMaxChars, admissionContextMaxPages, admissionContextTimeoutMs } = config;
	return {
		stateDir: configured ?? stateDir,
		mode: "local",
		configPath,
		promptMaxChars,
		admissionContextMaxPages,
		admissionContextTimeoutMs
	};
}
const GithubAccountsSchema = object({
	repository: string().trim().regex(/^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)?$/, "owner/name").default(""),
	cli: string().trim().default("")
});
const FeishuBotSchema = object({ cli: string().trim().default("") });
/** Source configuration keys that affect deployment setup and trigger a restart when changed. */
const SETUP_FIELDS = {
	github: Object.keys(GithubAccountsSchema.shape),
	feishu: Object.keys(FeishuBotSchema.shape)
};
/**
* A deployment with no GitHub repository or account: the GitHub Source is not installed, so there is nothing to read
* notifications from, push to, or open a pull request on. Tickets come from the local inbox and the deliverable is a
* commit on the ticket branch, which the operator reviews and merges by hand. `noreply` still has to be set because
* workers commit with `user.useConfigOnly`, so a local placeholder stands in for the account's GitHub noreply address;
* it never reaches GitHub, since nothing is pushed.
*/
const localDeployment = (machine) => ({
	...machine,
	repository: "",
	github: {
		cli: "",
		login: "",
		noreply: "superagent@localhost"
	}
});
/** Resolve a command name or absolute path to an executable file, ignoring the worker shim directory. */
function executable(name, path, exclude) {
	if ((name.includes("/") || name.includes("\\")) && !isAbsolute(name)) throw new Error(`${name} must be a command name or an absolute path`);
	const extensions = isWindows && !isAbsolute(name) && !/\.\w+$/.test(name) ? (process.env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean).map((extension) => extension.toLowerCase()) : [];
	const names = extensions.length > 0 ? extensions.map((extension) => `${name}${extension}`) : [name];
	const candidates = isAbsolute(name) ? names : path.split(delimiter).filter((dir) => isAbsolute(dir) && !(exclude && sameDirectory(dir, exclude))).flatMap((dir) => names.map((candidate) => join(dir, candidate)));
	for (const candidate of candidates) try {
		if (statSync(candidate).isFile()) {
			accessSync(candidate, constants.X_OK);
			return candidate;
		}
	} catch {}
	throw new Error(`${name} is not an executable file${isAbsolute(name) ? "" : " on PATH"}`);
}
/** Run startup checks through DSH's worker subprocess service with worker shims removed from PATH so a `gh` wrapper script reaches the real binary. */
function workerProbe(subprocess, stateDir, cwd, signal) {
	const path = withoutDirectory(process.env.PATH ?? "", workerBin(stateDir));
	const timeout = () => AbortSignal.any([signal, AbortSignal.timeout(6e4)]);
	return (argv, extra) => {
		const command = probeEnv(path, agentGhConfig(stateDir), argv, extra);
		return runAsWorker(subprocess, command.argv, cwd, timeout(), command.env);
	};
}
const GithubUser = object({
	login: string().regex(/^[A-Za-z0-9-]+$/),
	id: number().int().positive()
});
const RepositoryAccess = object({
	name: string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
	push: boolean().nullable()
});
function parsed(schema, text) {
	let value;
	try {
		value = JSON.parse(text);
	} catch {
		return;
	}
	const result = schema.safeParse(value);
	return result.success ? result.data : void 0;
}
/** Verify the agent's GitHub CLI identity and push access to the configured repository. */
async function resolveDeployment(machine, github, probe, path = process.env.PATH ?? "") {
	const { stateDir } = machine;
	const accounts = GithubAccountsSchema.parse(github ?? {});
	const remote = accounts.repository;
	if (!remote) throw new SetupError("repositoryUnset");
	if (!accounts.cli) throw new SetupError("agentCliUnset");
	let cli;
	try {
		cli = executable(accounts.cli, path, workerBin(stateDir));
	} catch (error) {
		throw new SetupError("agentCliMissing", { output: reason(error) });
	}
	const text = await probe([
		cli,
		"api",
		"user"
	]).catch((error) => {
		throw new SetupError("agentCliSignedOut", { output: reason(error) });
	});
	const agent = parsed(GithubUser, text);
	if (!agent) throw new SetupError("agentCliNoAccount");
	const access = parsed(RepositoryAccess, await probe([
		cli,
		"api",
		`repos/${remote}`,
		"--jq",
		"{name: .full_name, push: .permissions.push}"
	]).catch((error) => {
		throw new SetupError("repositoryUnreadable", {
			account: agent.login,
			repository: remote,
			output: reason(error)
		});
	}));
	if (!access) throw new SetupError("repositoryUnreported", { repository: remote });
	const repository = access.name;
	if (access.push !== true) throw new SetupError("repositoryReadOnly", {
		account: agent.login,
		repository
	});
	return {
		...machine,
		repository,
		github: {
			cli,
			login: agent.login,
			noreply: `${agent.id}+${agent.login}@users.noreply.github.com`
		}
	};
}
const AuthStatus = object({
	appId: string().regex(/^cli_[A-Za-z0-9]+$/),
	brand: _enum(["feishu", "lark"]).default("feishu"),
	identities: object({ bot: object({ status: string() }) })
});
const BotInfo = object({ bot: object({
	open_id: string().regex(/^ou_[A-Za-z0-9]+$/),
	app_name: string().default("")
}) });
const FEISHU_PROBE_ENV = {
	LARKSUITE_CLI_NO_UPDATE_NOTIFIER: "1",
	LARKSUITE_CLI_NO_SKILLS_NOTIFIER: "1"
};
/**
* Verify that the configured Feishu CLI is authenticated as a bot and restricted to strict mode `bot`.
* Workers invoke this CLI as `lark-cli`, so a CLI that also permits a user identity would let workers act as that user.
*/
async function resolveFeishuBot(machine, feishu, probe, path = process.env.PATH ?? "") {
	const { cli: name } = FeishuBotSchema.parse(feishu ?? {});
	if (!name) return void 0;
	const fail = (error) => {
		throw error instanceof SetupError ? error : new SetupError("feishuCliFailed", { output: reason(error) });
	};
	let cli = "";
	try {
		cli = executable(name, path, workerBin(machine.stateDir));
	} catch (error) {
		fail(error);
	}
	const run = (...args) => probe([cli, ...args], FEISHU_PROBE_ENV).catch(fail);
	const text = await run("auth", "status");
	const status = parsed(AuthStatus, text.slice(text.indexOf("{")));
	if (!status) return fail(new SetupError("feishuNoApp"));
	if (status.identities.bot.status !== "ready") fail(new SetupError("feishuBotNotReady", {
		app: status.appId,
		status: status.identities.bot.status
	}));
	const mode = /strict-mode:\s*(\w+)/.exec(await run("config", "strict-mode"))?.[1];
	if (mode !== "bot") fail(new SetupError("feishuUserIdentity", { mode: mode ?? "unknown" }));
	const info = parsed(BotInfo, (await run("api", "GET", "/open-apis/bot/v3/info", "--as", "bot", "--format", "ndjson")).split("\n")[0] ?? "");
	if (!info) return fail(new SetupError("feishuNoBot"));
	return {
		cli,
		appId: status.appId,
		brand: status.brand,
		botId: info.bot.open_id,
		name: info.bot.app_name
	};
}
// src/sources/feishu-channel.ts
/** Feishu or Lark AppLink that opens a chat; used when the message's own link was not delivered with the event. */
const feishuChatLink = (brand, chatId) => `https://applink.${brand === "lark" ? "larksuite.com" : "feishu.cn"}/client/chat/open?openChatId=${encodeURIComponent(chatId)}`;
/**
* True when Feishu permanently rejects a reply because the target message was recalled, withdrawn, or not found.
* Only a Feishu response carrying one of these error codes means the target message is gone; timeouts or crashes do not.
*/
const gone = (error) => error instanceof CliError && error.code !== void 0 && (error.code === 230011 || /withdrawn/i.test(error.message) || Math.floor(error.code / 100) === 2300 && /not found/i.test(error.message));
/** Replies in the topic of the target message; Feishu keeps at most one reply per idempotency key (the outgoing message's `message.id`). */
async function sendFeishu(host, message) {
	const messageId = message.channel.address.messageId;
	if (!messageId) throw new Error("Missing Feishu reply target");
	const reply = [
		"im",
		"+messages-reply",
		"--message-id",
		messageId,
		"--markdown",
		checkedImText(message.text),
		"--reply-in-thread",
		"--idempotency-key",
		message.id
	];
	try {
		await host.commands.lark(reply);
	} catch (error) {
		if (gone(error)) return "gone";
		throw error;
	}
	return "sent";
}
/** Fallback chat link on the bot's brand; the message's own deep link on its Trigger is preferred when available. */
const feishuLink = (address, links) => ({
	url: feishuChatLink(links.feishu?.brand ?? "feishu", address.chatId ?? ""),
	label: {
		zh: "飞书消息",
		en: "Feishu message"
	},
	...address.messageId ? { triggerId: feishuTriggerId(address.messageId) } : {}
});
// src/kv.ts
/** Define a single typed KV key; external Source plugins use `record` and `family` to type their own keys. */
const record = (key) => key;
/** Define a KV key family whose keys join `prefix` and name parts with `:` (or a custom `format`). */
function family(prefix, format = (...name) => name.join(":")) {
	return Object.assign((...name) => `${prefix}${format(...name)}`, { prefix });
}
const KV = {
	/** Executor: continuation count and last length-stop sequence, per assignment. */
	executor: { length: family("executor-length:") },
	/** Store: current database schema version. */
	store: { schema: record("schema") },
	/** Settings: current revision, per-block revision, and saved settings snapshots (including the current one). */
	settings: {
		revision: record("settings-revision"),
		block: family("settings-block-revision:"),
		version: family("settings-version:")
	},
	/** Prompts: current revision and saved prompt versions. */
	prompts: {
		revision: record("prompt-revision"),
		version: family("prompt-version:"),
		/** The built-in text of a prompt part an override was edited from, by its `base`, which shows what an upgrade changed. */
		builtIn: family("prompt-built-in:")
	},
	/** Runtime: the main Session's ID. */
	runtime: { masterId: record("master-id") },
	/** Sessions: prompt revisions each Session has worked under, ordered oldest first; the last entry (`.at(-1)`) is its active revision. */
	sessions: { prompts: family("session-prompts:") },
	/** Schema 11 migration: legacy main-Session queues imported into the effect table. */
	queues: {
		relays: record("relay-queue"),
		unsubscribed: record("subscription-results"),
		prompts: record("prompt-notification"),
		settings: record("settings-notification")
	},
	/** Per-Source resolved display names mapping a named ID (such as a Feishu chat ID) to its display name. */
	sources: { labels: family("source-labels:") },
	/**
	* GitHub Source: notification cursor and pending retries; per-Issue/PR read cursor shared by notification and polled reads;
	* per-stream cursor, start times by kind, and ETag; default-branch CI state; and per-PR CI fingerprint and revision (`revision`
	* counts reported CI changes so each produces a distinct Trigger ID).
	*/
	github: {
		since: record("github-since"),
		retries: record("github-retry"),
		cursor: family("github-cursor:"),
		stream: family("github-stream:"),
		branchCi: record("github-branch-ci"),
		ci: family("github-ci:")
	},
	/**
	* Feishu Source: known chats (`true` for direct messages); per-chat history cursor and active topics mapped from topic ID
	* to last-seen timestamp; and per-polled-thread seen message IDs and initialization flag.
	*/
	feishu: {
		chats: record("feishu-chats"),
		history: family("feishu-history:"),
		topics: family("feishu-history-threads:"),
		seen: family("thread-seen:"),
		initialized: family("thread-initialized:")
	}
};
// src/sources/poll.ts
/** Shared polling helpers for subscribed threads, overlap-safe cursors, and timer-friendly delays. */
/** How long a subscribed Thread with no live Ticket continues to be polled after its last Trigger or Ticket end. */
const POLL_HORIZON_MS = 12096e5;
/** True when a subscribed thread has a live ticket or recent activity/completion within `POLL_HORIZON_MS`. */
function polled(ctx, thread, now = Date.now()) {
	const tickets = thread.subscriptions.map((id) => ctx.tickets.get(id));
	if (tickets.some((ticket) => !!ticket && liveTicket(ticket))) return true;
	const times = [thread.lastAt ?? thread.createdAt, ...tickets.map((ticket) => ticket?.ended?.at ?? "")].map(Date.parse).filter(Number.isFinite);
	return now - Math.max(...times) < POLL_HORIZON_MS;
}
/** Steps a poll start timestamp back by 5 seconds so late-arriving remote events are not missed; deterministic trigger IDs deduplicate overlaps. */
const cursorAt = (started) => (/* @__PURE__ */ new Date(Date.parse(started) - 5e3)).toISOString();
/** Polls each subscribed Thread of `source` within the horizon independently; records failures on the Thread as `pollError` (unless `stopped()`) and clears `pollError` on success. */
async function pollThreads$1(ctx, source, stopped, poll, skip = () => false) {
	for (const thread of ctx.threads.subscribed(source)) {
		if (stopped()) return;
		if (skip(thread) || !polled(ctx, thread)) continue;
		try {
			await poll(thread);
			ctx.threads.patch(thread.key, { pollError: void 0 });
		} catch (error) {
			if (stopped()) return;
			ctx.threads.patch(thread.key, { pollError: String(error) });
		}
	}
}
// src/sources/feishu-loops.ts
/** Feishu background loops: live event stream consumer, chat/topic history backfill, chat name refresh, and subscribed thread polling. */
const runFeishu = (ctx, signal) => Promise.allSettled([
	watch,
	backfillLoop,
	chatNamesLoop
].map((loop) => loop(ctx, signal)));
/** How many seen message ids a thread's checkpoint keeps; an aged-out id only costs a duplicate trigger, which the Engine drops. */
const SEEN_WINDOW = 500;
const enabled = (ctx) => ctx.config(SOURCE);
const bot = (ctx) => {
	const resolved = ctx.deployment.feishu;
	if (!resolved) throw new Error("The Feishu Source has no working bot CLI");
	return resolved;
};
async function receive(ctx, trigger) {
	await ctx.receive(trigger);
	const chatId = String(trigger.meta.chatId ?? "");
	if (!chatId) return;
	const name = ctx.state.get(KV.sources.labels("feishu"))?.[chatId] ?? chatId;
	const chat = trigger.meta.direct === true ? { value: {
		zh: "私聊",
		en: "Direct message"
	} } : { value: name };
	for (const ref of trigger.threads) ctx.threads.describe(threadKey(ref), {
		url: chatLink(ctx, chatId),
		facts: { chat }
	});
}
const chatLink = (ctx, chatId) => feishuChatLink(ctx.deployment.feishu?.brand ?? "feishu", chatId);
function available(ctx) {
	if (ctx.configured() && ctx.deployment.feishu) return true;
	const waiting = health("paused", ctx.configured() ? "feishuCliUnset" : "setupPending");
	ctx.report("feishu", ctx.problem ? {
		state: "paused",
		detail: ctx.problem.detail
	} : waiting);
	return false;
}
/** Runs the live event consumer only while the Source is enabled; disabling it stops the consumer within five seconds. */
async function watch(ctx, signal) {
	await ctx.ready;
	if (!available(ctx)) return;
	let retry;
	while (!signal.aborted) {
		if (!enabled(ctx)) {
			ctx.report("feishu", health("paused", "sourceOff"));
			await setTimeout$1(5e3, void 0, { signal }).catch(() => {});
			continue;
		}
		const running = new AbortController();
		const check = setInterval(() => {
			if (!enabled(ctx)) running.abort();
		}, 5e3);
		const stop = () => running.abort();
		signal.addEventListener("abort", stop, { once: true });
		const began = Date.now();
		try {
			await consume(ctx, running.signal);
		} catch (error) {
			if (!running.signal.aborted) ctx.report("feishu", {
				state: "error",
				detail: String(error)
			});
		} finally {
			clearInterval(check);
			signal.removeEventListener("abort", stop);
		}
		if (running.signal.aborted) continue;
		retry = consumerRetry(retry, Date.now() - began);
		await setTimeout$1(retry, void 0, { signal }).catch(() => {});
	}
}
/** Wait before restarting the event consumer: 1s after a run that stayed up for a minute, otherwise exponential backoff up to 60s. */
const consumerRetry = (previous, ranMs) => previous === void 0 || ranMs >= 6e4 ? 1e3 : Math.min(previous * 2, 6e4);
async function consume(ctx, signal) {
	const argv = [...runtimeArgv(bot(ctx).cli, [
		"event",
		"consume",
		"im.message.receive_v1",
		"--as",
		"bot"
	])];
	const child = spawn(argv[0], argv.slice(1), {
		stdio: [
			"pipe",
			"pipe",
			"pipe"
		],
		env: {
			...process.env,
			LARKSUITE_CLI_NO_UPDATE_NOTIFIER: "1",
			LARKSUITE_CLI_NO_SKILLS_NOTIFIER: "1"
		}
	});
	const stdout = createInterface({ input: child.stdout });
	const stderr = createInterface({ input: child.stderr });
	let chain = Promise.resolve();
	let diagnostic = "";
	let ready = false;
	let eventError = false;
	const stop = () => {
		child.stdin.end();
		child.kill("SIGTERM");
	};
	signal.addEventListener("abort", stop, { once: true });
	const timeout = setTimeout(() => {
		diagnostic = "Feishu event consumer did not become ready within 45 seconds";
		stop();
	}, 45e3);
	stderr.on("line", (line) => {
		diagnostic = line.slice(0, 4e3);
		if (line.startsWith("[event] ready")) {
			ready = true;
			clearTimeout(timeout);
			if (!eventError) ctx.report("feishu", {
				state: "ready",
				detail: "Listening for bot events",
				at: (/* @__PURE__ */ new Date()).toISOString()
			});
		} else if (/WARN|drop|error/.test(line)) ctx.report("feishu", {
			state: "error",
			detail: diagnostic
		});
	});
	stdout.on("line", (line) => {
		chain = chain.then(async () => {
			if (line.length > 1048576) throw new Error("Feishu event exceeds 1 MiB");
			const trigger = feishuTrigger(JSON.parse(line), bot(ctx).botId, bot(ctx).appId);
			if (!trigger || !enabled(ctx)) return;
			const chats = ctx.state.get(KV.feishu.chats) ?? {};
			chats[String(trigger.meta.chatId)] = trigger.meta.direct === true;
			ctx.state.set(KV.feishu.chats, chats);
			await receive(ctx, trigger);
		}).catch((error) => {
			eventError = true;
			ctx.report("feishu", {
				state: "error",
				detail: String(error)
			});
		});
	});
	try {
		await new Promise((resolve, reject) => {
			child.once("error", reject);
			const exited = (code) => /* @__PURE__ */ new Error(`Feishu event consumer exited (${code}, ready=${ready}): ${diagnostic}`);
			child.once("close", (code) => signal.aborted ? resolve() : reject(exited(code)));
		});
	} finally {
		clearTimeout(timeout);
		signal.removeEventListener("abort", stop);
		stdout.close();
		stderr.close();
		await chain;
	}
}
/** Refreshes the map of joined chats (`chat_id -> name`); throws on failure so the previously stored list remains intact. */
async function refreshChatNames(ctx, signal) {
	const commands = ctx.commands.withSignal(signal);
	const result = looseObject({ chats: array(looseObject({
		chat_id: string(),
		name: string().nullish()
	})).optional() }).parse(await commands.lark([
		"im",
		"+chat-list",
		"--page-all",
		"--page-size",
		"100"
	]));
	const names = Object.fromEntries((result.chats ?? []).filter((chat) => chat.name).map((chat) => [chat.chat_id, chat.name]));
	ctx.state.set(KV.sources.labels(SOURCE), names);
	return names;
}
/** Rereads the chat list every minute independently of history backfill (whose rounds can take much longer), so newly joined chats appear within a minute. */
async function chatNamesLoop(ctx, signal) {
	await ctx.ready;
	if (!available(ctx)) return;
	while (!signal.aborted) {
		if (enabled(ctx)) try {
			await refreshChatNames(ctx, signal);
		} catch {}
		await setTimeout$1(6e4, void 0, { signal }).catch(() => {});
	}
}
async function backfillLoop(ctx, signal) {
	await ctx.ready;
	if (!available(ctx)) {
		ctx.report("history", health("paused", "feishuBotMissing"));
		return;
	}
	while (!signal.aborted) {
		const config = enabled(ctx);
		if (!config) {
			ctx.report("history", health("paused", "sourceOff"));
			await setTimeout$1(6e4, void 0, { signal }).catch(() => {});
			continue;
		}
		const seen = ctx.state.get(KV.feishu.chats) ?? {};
		const known = Object.entries(seen).filter(([, direct]) => direct && config.directMessages);
		const chats = {
			...Object.fromEntries(config.chats.map((chat) => [chat.chatId, false])),
			...Object.fromEntries(known)
		};
		const errors = [];
		const tally = { skipped: 0 };
		for (const [chatId, direct] of Object.entries(chats)) {
			if (signal.aborted) break;
			const started = (/* @__PURE__ */ new Date()).toISOString();
			const cursorKey = KV.feishu.history(chatId);
			const since = ctx.state.get(cursorKey);
			if (since === void 0) {
				ctx.state.set(cursorKey, started);
				continue;
			}
			try {
				await backfillChat(ctx, chatId, direct, since, started, signal, tally);
				if (!signal.aborted) ctx.state.set(cursorKey, cursorAt(started));
			} catch (error) {
				if (!signal.aborted) errors.push(`${chatId}: ${String(error)}`);
			}
		}
		await pollThreads(ctx, signal, tally);
		const skipped = tally.skipped ? `; ${tally.skipped} unreadable messages skipped` : "";
		if (!signal.aborted) ctx.report("history", errors.length ? {
			state: "error",
			detail: errors.join("\n")
		} : {
			state: "ready",
			detail: `Configured groups and known direct chats recovered${skipped}`,
			at: (/* @__PURE__ */ new Date()).toISOString()
		});
		await setTimeout$1(6e4, void 0, { signal }).catch(() => {});
	}
}
/**
* Backfills chat messages and active topic replies between `since` and `until` before the caller advances the chat cursor.
* Topics are stored as `{ id: lastSeenAt }`, and unsubscribed topics older than the polling horizon are pruned.
*/
async function backfillChat(ctx, chatId, direct, since, until, signal, tally = { skipped: 0 }) {
	const commands = ctx.commands.withSignal(signal);
	const topicsKey = KV.feishu.topics(chatId);
	const topics = { ...ctx.state.get(topicsKey) };
	const scan = async (kind, id) => {
		let page;
		const pages = /* @__PURE__ */ new Set();
		do {
			if (signal.aborted) throw signal.reason;
			const seconds = (time) => String(Math.floor(Date.parse(time) / 1e3));
			const parameters = {
				container_id_type: kind,
				container_id: id,
				start_time: seconds(since),
				end_time: seconds(until),
				sort_type: "ByCreateTimeAsc",
				page_size: 50,
				...page ? { page_token: page } : {}
			};
			const request = [
				"api",
				"GET",
				"/open-apis/im/v1/messages",
				"--params",
				JSON.stringify(parameters)
			];
			const result = HistoryPageSchema.parse(await commands.lark(request));
			for (const message of validItems(HistoricalMessageSchema, result.items, tally)) {
				if (message.chat_id !== chatId || kind === "thread" && message.thread_id !== id) throw new Error("Feishu history returned a message outside the requested chat or thread");
				if (message.deleted) continue;
				const at = feishuTime(message.create_time);
				if (message.thread_id && !(Date.parse(topics[message.thread_id] ?? "") >= Date.parse(at))) topics[message.thread_id] = at;
				const trigger = feishuTrigger(historyEvent(message, chatId, direct), bot(ctx).botId, bot(ctx).appId);
				if (trigger) await receive(ctx, trigger);
			}
			if (result.has_more && (!result.page_token || pages.has(result.page_token))) throw new Error("Feishu history pagination did not advance");
			page = result.has_more ? result.page_token : void 0;
			if (page) pages.add(page);
		} while (page);
	};
	await scan("chat", chatId);
	const followed = new Set(ctx.threads.subscribed(SOURCE).filter((thread) => polled(ctx, thread)).map((thread) => String(thread.meta.threadId ?? ctx.triggers.latest(thread.key)?.meta.threadId ?? "")));
	for (const [id, seen] of Object.entries(topics)) if (!followed.has(id) && Date.parse(until) - Date.parse(seen) >= 12096e5) delete topics[id];
	ctx.state.set(topicsKey, topics);
	for (const id of Object.keys(topics)) await scan("thread", id);
	ctx.state.set(topicsKey, topics);
}
/** Resolves the retained source message reference for polling a subscribed thread. */
function threadRef(ctx, thread) {
	const meta = thread.meta;
	if (meta.chatId && meta.messageId && meta.sourceTriggerId) return {
		triggerId: meta.sourceTriggerId,
		chatId: meta.chatId,
		messageId: meta.messageId
	};
	const trigger = ctx.triggers.latest(thread.key);
	return trigger ? feishuRef(trigger) : void 0;
}
/** Polls subscribed Feishu threads within the polling horizon so replies missed by the live stream become triggers. */
async function pollThreads(ctx, signal, tally) {
	await pollThreads$1(ctx, SOURCE, () => !!signal?.aborted, (thread) => pollThread(ctx, thread, signal, tally));
}
async function pollThread(ctx, thread, signal, tally) {
	const ref = threadRef(ctx, thread);
	if (!ref) throw new Error("Subscribed thread has no retained source message");
	const config = enabled(ctx);
	if (!config) return;
	const commands = ctx.commands.withSignal(signal);
	const pageSize = config.readPageSize;
	const checkpoint = KV.feishu.seen(thread.key);
	const known = new Set(ctx.state.get(checkpoint) ?? []);
	const initialized = ctx.state.get(KV.feishu.initialized(thread.key));
	if (!initialized) {
		for (const section of ["root", "parent"]) {
			const result = await readFeishu(commands, ref, `feishu/${ref.triggerId}/${section}`, pageSize);
			if ("message" in result && result.message) known.add(result.message.message_id);
		}
		ctx.state.set(checkpoint, [...known]);
	}
	const direct = ctx.state.get(KV.feishu.chats)?.[ref.chatId] === true;
	const since = Date.parse(thread.createdAt);
	const root = thread.ref.id.slice(thread.ref.id.indexOf(":") + 1);
	let resource = `feishu/${ref.triggerId}/thread`;
	while (resource) {
		if (signal?.aborted) return;
		const result = await readFeishu(commands, ref, resource, pageSize, "desc");
		if (!("messages" in result)) throw new Error("Expected Feishu thread messages");
		if (tally && "skipped" in result) tally.skipped += result.skipped ?? 0;
		if ("thread_id" in result && result.thread_id && thread.meta.threadId !== result.thread_id) ctx.threads.patch(thread.key, { threadId: result.thread_id });
		const encounteredKnown = result.messages.some((message) => known.has(message.message_id));
		const { botId, appId } = bot(ctx);
		for (const message of result.messages.filter((item) => !known.has(item.message_id) && !item.deleted).reverse()) {
			if (signal?.aborted) return;
			const trigger = feishuTrigger(topicEvent(message, ref.chatId, direct, root), botId, appId);
			if (!trigger || !initialized && Date.parse(trigger.at) < since) continue;
			await receive(ctx, trigger);
		}
		result.messages.forEach((message) => known.add(message.message_id));
		const ids = [...known];
		ctx.state.set(checkpoint, ids.length > SEEN_WINDOW ? ids.slice(-500) : ids);
		if (initialized && encounteredKnown) break;
		resource = result.next_resource;
	}
	ctx.state.set(KV.feishu.initialized(thread.key), true);
}
// src/sources/feishu.ts
const MembersSchema = looseObject({
	users: array(looseObject({
		member_id: string(),
		name: string()
	})),
	has_more: boolean(),
	truncations: array(unknown()).optional()
});
const FeishuConfigSchema = FeishuBotSchema.extend({
	readPageSize: number().int().min(1).max(50).default(20),
	linkTimeoutMs: number().int().min(1).max(9e4).default(5e3),
	chats: array(object({
		chatId: string().regex(/^oc_[a-zA-Z0-9]+$/),
		name: string().trim().max(60).optional(),
		listen: _enum(["mentions", "all"])
	}).strict()).refine((chats) => new Set(chats.map((chat) => chat.chatId)).size === chats.length, "Duplicate chat IDs").default([]),
	directMessages: boolean().default(true),
	otherChats: _enum(["none", "mentions"]).default("none")
}).strict();
const feishuKind = {
	kind: SOURCE,
	refreshLabels: (host, signal) => refreshChatNames(sourceContext(host, feishuKind), signal),
	title: {
		zh: "飞书",
		en: "Feishu"
	},
	description: {
		zh: "接收下列群和私聊中发给机器人的消息，补收群历史并轮询订阅的线程。",
		en: "Receives messages to the bot in these chats and direct messages, recovers chat history and polls subscribed Threads."
	},
	schema: FeishuConfigSchema,
	fields: [
		{
			key: "cli",
			type: "text",
			label: {
				zh: "机器人的 lark-cli",
				en: "Bot lark-cli"
			},
			hint: {
				zh: "命令名或绝对路径，指向只允许机器人身份（strict mode bot）的 lark-cli 配置；执行器以 lark-cli 调用它。保存时读取应用和机器人，然后重启 dsh-superagent。",
				en: "A command name or absolute path of a lark-cli configuration that allows only the bot identity (strict mode bot); the Executor calls it as lark-cli. Saving reads the app and the bot, then restarts dsh-superagent."
			}
		},
		{
			key: "chats",
			type: "rows",
			label: {
				zh: "接收的群",
				en: "Chats"
			},
			hint: {
				zh: "“仅 @”只接收 @ 机器人的消息和已有工单的线程；“全部消息”也接收其余消息，评估可以按规则从中推断工作，需要机器人有读取全部消息的权限。",
				en: "\"@ only\" receives messages that mention the bot and Threads that have Tickets; \"All\" also receives the rest, from which Eval may infer work under the rules; the bot needs permission to read all messages."
			},
			columns: [{
				key: "chatId",
				type: "text",
				label: {
					zh: "群",
					en: "Chat"
				},
				pattern: "oc_[a-zA-Z0-9]+",
				choose: {
					zh: "选择机器人已加入的群",
					en: "Choose a chat the bot has joined"
				},
				refresh: {
					zh: "刷新群列表",
					en: "Refresh chats"
				}
			}, {
				key: "listen",
				type: "select",
				label: {
					zh: "接收",
					en: "Receive"
				},
				options: [{
					value: "mentions",
					label: {
						zh: "仅 @",
						en: "@ only"
					}
				}, {
					value: "all",
					label: {
						zh: "全部消息",
						en: "All"
					}
				}]
			}]
		},
		{
			key: "otherChats",
			type: "select",
			label: {
				zh: "其他群",
				en: "Other chats"
			},
			options: [{
				value: "none",
				label: {
					zh: "不接收",
					en: "Not received"
				}
			}, {
				value: "mentions",
				label: {
					zh: "仅 @",
					en: "@ only"
				}
			}],
			hint: {
				zh: "机器人已加入、但没列在上面的群。“仅 @”接收那里 @ 机器人的消息；谁的消息能发起工作看策略里的准入。",
				en: "Chats the bot has joined that are not listed above. \"@ only\" receives messages there that mention the bot; whose messages may originate work is the Policy's admission."
			}
		},
		{
			key: "directMessages",
			type: "switch",
			label: {
				zh: "接收私聊",
				en: "Direct messages"
			}
		},
		{
			key: "readPageSize",
			type: "number",
			advanced: true,
			min: 1,
			max: 50,
			label: {
				zh: "每页消息数",
				en: "Messages per page"
			},
			hint: {
				zh: "智能体读取线程和群历史时，每页的消息数。",
				en: "Messages per page when agents read Threads and chat history."
			}
		},
		{
			key: "linkTimeoutMs",
			type: "number",
			advanced: true,
			min: 1,
			max: 9e4,
			label: {
				zh: "原消息链接的查询时限 / 毫秒",
				en: "Original message link time limit / ms"
			},
			hint: {
				zh: "查询原消息链接最多等待的时间；超时后智能体改为直接读取原消息。",
				en: "How long to wait for an original message's link; after that, agents read the message itself."
			}
		}
	],
	health: ["feishu", "history"],
	scope({ meta }, config) {
		if (meta.direct === true) return config.directMessages ? {
			listened: true,
			observed: false,
			row: "direct"
		} : {
			listened: false,
			reason: "direct_messages_not_allowed"
		};
		const chat = config.chats.find((item) => item.chatId === meta.chatId);
		if (chat) return {
			listened: true,
			observed: chat.listen === "all",
			row: chat.chatId
		};
		return config.otherChats === "mentions" ? {
			listened: true,
			observed: false,
			row: "other"
		} : {
			listened: false,
			reason: "chat_not_allowed"
		};
	},
	channel: {
		allowed: (address, config) => feishuKind.scope({ meta: {
			chatId: address.chatId ?? "",
			direct: address.direct === "true"
		} }, config).listened,
		send: sendFeishu,
		link: feishuLink
	},
	threadContext: feishuThreadContext,
	find: (query) => ({
		threads: [],
		terms: [...new Set(query.match(/om_[A-Za-z0-9_-]+/g) ?? [])]
	}),
	repliesTo: (trigger) => typeof trigger.meta.parentId === "string" ? feishuTriggerId(trigger.meta.parentId) : void 0,
	policy: {
		unnamed: {
			person: {
				zh: "飞书用户",
				en: "Feishu user"
			},
			bot: {
				zh: "飞书机器人",
				en: "Feishu bot"
			}
		},
		schema: object({
			allowed: array(object({
				id: string().regex(/^ou_[a-zA-Z0-9]+$/),
				name: string().trim().max(100).optional()
			}).strict()).refine((users) => new Set(users.map((user) => user.id)).size === users.length, "Duplicate open_ids").default([]),
			syncChat: string().regex(/^(oc_[a-zA-Z0-9]+)?$/).default(""),
			bots: array(object({
				id: string().regex(/^(cli|ou)_[a-zA-Z0-9]+$/),
				name: string().trim().max(100).optional()
			}).strict()).refine((bots) => new Set(bots.map((bot) => bot.id)).size === bots.length, "Duplicate bot ids").optional()
		}).strict(),
		fields: [
			{
				key: "allowed",
				type: "rows",
				label: {
					zh: "能发起工作的飞书用户",
					en: "Feishu users who may originate work"
				},
				columns: [{
					key: "id",
					type: "text",
					label: {
						zh: "open_id",
						en: "open_id"
					},
					pattern: "ou_[a-zA-Z0-9]+"
				}, {
					key: "name",
					type: "text",
					label: {
						zh: "名字",
						en: "Name"
					},
					optional: true
				}]
			},
			{
				key: "syncChat",
				type: "text",
				pattern: "(oc_[a-zA-Z0-9]+)?",
				label: {
					zh: "同步来源群",
					en: "Sync chat"
				},
				choose: {
					zh: "不同步",
					en: "Do not sync"
				},
				hint: {
					zh: "同步时，名单变成这个群里的人：新成员加入，离开的人移除，名字取群里的名字。启动时和点同步时进行。",
					en: "Syncing makes the list the people in this chat: new members join, people who left are removed, and names follow the chat. It runs at startup and on Sync."
				}
			},
			{
				key: "bots",
				type: "rows",
				label: {
					zh: "消息可以成为候选的机器人",
					en: "Bots whose messages may become candidates"
				},
				hint: {
					zh: "名单里的机器人在接收的群里发的消息成为推断的候选，交给评估；它们不能发起明确的请求，也不能停止工单。其他机器人的消息不接收。",
					en: "Messages of a bot on this list, in chats the Source receives, become inferred candidates for an assessment; they never make an explicit request or stop a ticket. Other bots' messages are not admitted."
				},
				columns: [{
					key: "id",
					type: "text",
					label: {
						zh: "App ID 或 open_id",
						en: "App ID or open_id"
					},
					pattern: "(cli|ou)_[a-zA-Z0-9]+"
				}, {
					key: "name",
					type: "text",
					label: {
						zh: "名字",
						en: "Name"
					},
					optional: true
				}]
			}
		],
		explicit: {
			zh: "名单内的人 @ 机器人或私聊机器人，总是明确的请求，不需要配置。",
			en: "Someone on the list who mentions the bot or messages it directly always makes an explicit request; that needs no setting."
		},
		rows(stored) {
			const config = FeishuConfigSchema.parse(stored);
			const mentions = {
				zh: "仅 @",
				en: "@ only"
			};
			return [
				...config.chats.map((chat) => ({
					id: chat.chatId,
					label: chat.name || chat.chatId,
					note: chat.listen === "all" ? {
						zh: "全部消息",
						en: "All"
					} : mentions,
					cells: {
						listedUnaddressed: chat.listen === "all",
						unlistedAddressed: true,
						unlistedUnaddressed: chat.listen === "all"
					}
				})),
				{
					id: "other",
					label: {
						zh: "其他群",
						en: "Other chats"
					},
					note: config.otherChats === "mentions" ? mentions : {
						zh: "不接收",
						en: "Not received"
					},
					cells: {
						listedUnaddressed: false,
						unlistedAddressed: config.otherChats === "mentions",
						unlistedUnaddressed: false
					}
				},
				{
					id: "direct",
					label: {
						zh: "私聊",
						en: "Direct messages"
					},
					note: config.directMessages ? {
						zh: "接收",
						en: "Received"
					} : {
						zh: "不接收",
						en: "Not received"
					},
					cells: {
						listedUnaddressed: false,
						unlistedAddressed: config.directMessages,
						unlistedUnaddressed: false
					}
				}
			];
		},
		sync: {
			label: {
				zh: "立即同步",
				en: "Sync now"
			},
			ready: (part) => !!part.syncChat,
			async run(host, part, signal) {
				const commands = sourceContext(host, feishuKind).commands.withSignal(signal);
				const members = [
					"im",
					"+chat-members-list",
					"--chat-id",
					String(part.syncChat),
					"--member-types",
					"user",
					"--page-all",
					"--page-limit",
					"0"
				];
				const result = MembersSchema.parse(await commands.lark(members));
				if (result.has_more || result.truncations?.length) throw new Error("Feishu returned an incomplete member list");
				const users = new Map(result.users.map((user) => [user.member_id, user.name]));
				const known = new Set(part.allowed.map((entry) => entry.id));
				return {
					...part,
					allowed: [...part.allowed.filter((entry) => users.has(entry.id)).map((entry) => ({
						...entry,
						name: users.get(entry.id)
					})), ...result.users.filter((user) => !known.has(user.member_id)).map((user) => ({
						id: user.member_id,
						name: user.name
					}))]
				};
			}
		}
	},
	environment: {
		variables: [{
			key: "DSH_SUPERAGENT_FEISHU_BOT",
			description: {
				zh: "飞书机器人；lark-cli 以它行事",
				en: "The Feishu bot; lark-cli acts as it"
			}
		}, {
			key: "DSH_SUPERAGENT_FEISHU_CHAT",
			description: {
				zh: "接下工单的飞书群 chat_id；工单不是从飞书来的时为空",
				en: "chat_id of the Feishu chat that started the ticket; empty when the ticket did not start on Feishu"
			}
		}],
		values: ({ deployment, trigger }) => ({
			DSH_SUPERAGENT_FEISHU_BOT: deployment.feishu ? deployment.feishu.name || deployment.feishu.botId : "",
			DSH_SUPERAGENT_FEISHU_CHAT: trigger?.source === "feishu" ? String(trigger.meta.chatId ?? "") : ""
		})
	},
	facts: (deployment) => deployment?.feishu ? { cli: {
		zh: `当前机器人 ${deployment.feishu.name || deployment.feishu.botId}`,
		en: `Current bot ${deployment.feishu.name || deployment.feishu.botId}`
	} } : {}
};
/** Returns the Feishu Source's settings, falling back to schema defaults while the Feishu plugin is disabled. */
const feishuSettings = (sources) => sources.instance("feishu")?.config ?? FeishuConfigSchema.parse({});
const name = "dsh-superagent-feishu";
const inject = ["orchestrator"];
function apply(ctx) {
	ctx.effect(() => ctx.orchestrator.sources.register(feishuKind), "feishu: source kind");
	ctx.effect(() => {
		const controller = new AbortController();
		const running = ctx.orchestrator.sources.instances().filter((instance) => instance.kind === feishuKind.kind && instance.installed).map((instance) => runFeishu(sourceContext(ctx.orchestrator, feishuKind, instance.id), controller.signal));
		return async () => {
			controller.abort();
			await Promise.all(running);
		};
	});
}
export { feishuTrigger as A, verifyEnvironment as B, feishuRead as C, feishuRef as D, SOURCE as E, agentVariables as F, validItems as G, workerBin as H, applyEnvironment as I, SetupError as J, ABSOLUTE_PATH as K, runAsWorker as L, historyEvent as M, withMentionNames as N, feishuThreadId as O, WORKER_COMMANDS as P, sameDirectory as R, workerProbe as S, readFeishuLink as T, writeEnvironment as U, withoutDirectory as V, Commands as W, LIMITS as Y, defaultStateDir as _, name as a, resolveDeployment as b, pollThreads as c, POLL_HORIZON_MS as d, KV as f, SETUP_FIELDS as g, Config as h, inject as i, feishuTriggerId as j, feishuTime as k, refreshChatNames as l, feishuChatLink as m, feishuKind as n, backfillChat as o, family as p, commandShell as q, feishuSettings as r, consumerRetry as s, apply as t, threadRef as u, localDeployment as v, feishuReferences as w, resolveFeishuBot as x, machineOf as y, verifyDirectory as z };
