/** Application composition root and lifecycle manager for dsh-superagent. */
import { Service, type Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-api-session-controller'
import type {} from '@deepseek-ai/dsh-session-persistence'
import type {} from '@deepseek-ai/dsh-workspace'
import type {} from '@deepseek-ai/dsh-permission-presets'
import type {} from '@deepseek-ai/dsh-system-prompt'
import type {} from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-skill'
import type {} from '@deepseek-ai/dsh-subprocess'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { Engine, key, latestAssignment, liveTicket, reasonText, type EngineForSettings, type ReceiveResult, type Ticket, type Trigger } from '../core/index.ts'
import { allowedSender, settingsPolicy } from '../policy.ts'
import { SourceRegistry } from '../sources/registry.ts'
import { Commands } from '../infra/commands.ts'
import type { Deployment, Machine } from '../deployment.ts'
import { environmentOf, ticketEnvironment, type Variable } from './execution-environment.ts'
import { WatchdogLoop, assignmentStates, quietMinutes, stalledIds, watchdogDigest, watchdogDue, watchdogProblems } from './watchdog.ts'
import { shardSessionIds, triggerSessionId } from './shards.ts'
import type { SetupProblem } from '../setup.ts'
import { DshExecutor, sourceTrigger, triggerMessage, workerSessionId } from '../executor/dsh.ts'
import { Verification } from '../executor/verification.ts'
import { runAsWorker } from '../infra/environment.ts'
import { ticketCard } from './cards.ts'
import { MasterAssessor } from './assessment.ts'
import { KV } from '../kv.ts'
import { Store } from './store.ts'
import { evalsHealth } from './views/overview.ts'
import { executorLoad, queuedForSlot } from './views/tickets.ts'
import { INSTANCE_STATUS_INTERVAL_MS, INSTANCE_STATUS_SCHEMA, touchInstanceStatus, writeInstanceStatus, type InstanceStatus } from './instance-status.ts'
import { acquireStateLock } from './state-lock.ts'
import { dataHomeProblem } from './instance-roots.ts'
import { TextCache } from './cache.ts'
import { Effects } from './effects.ts'
import { Prompts } from './prompts.ts'
import { registerHttp, type HttpHost } from './http.ts'
import { RETRY_KEY_PATTERN } from './api.ts'
import type { LinkTarget } from './views/records.ts'
import { candidateCard, repliedTo, sourceLink, type LinkHost } from './links.ts'
import { eventNotice, followupNotice } from './notices.ts'
import { pullEndNotices } from '../sources/github-pull.ts'
import { HealthBoard } from '../infra/health.ts'
import { Outbox } from './outbox.ts'
import { ProgressNotifier } from './progress.ts'
import { CommandAudit, commandAuditFile } from './command-audit.ts'
import { Approvals, CommandGate, approvalsFile } from './command-gate.ts'
import { Passes } from './passes.ts'
import { Setup } from './setup.ts'
import { until } from '../executor/background.ts'
import { feishuSettings } from '../sources/feishu.ts'
import { health, type Health, type SourceContext, type SourceHost } from '../sources/host.ts'
import { Sessions } from './sessions.ts'
import { Monitor } from './monitor.ts'
import { ScreenWall } from './screen.ts'
import { Settings } from './settings.ts'
import { instancesOf, type Settings as SettingsValue, type SettingsSave } from '../policy.ts'
import { declarativeFileNames, loadDeclarative, resolveDeclarativePath } from './config-file.ts'
import { DeclarativeWriteBack } from './config-write.ts'
import { watchDeclarative } from './config-watch.ts'
import { sourceContextOf, type SourceContextDeps } from './source-context.ts'
import type { ResourceHost } from './resources.ts'
import { mainTools, type MainToolsHost } from './tools/main.ts'
import { executorTools, type ExecutorToolsHost } from './tools/executor.ts'
import { CHAT_ROUTER_PROMPT, type ChatRouterHost } from '../chat-router/host.ts'
import { briefOf, rosterOf, teamRole } from '../chat-router/config.ts'
import { chatRouterTools, type DispatchedTask } from '../chat-router/tools.ts'
import { submitChatTicket } from '../chat-router/submit.ts'
import { ChatReplyWatcher } from '../chat-router/channel.ts'
import { inboxDir } from '../sources/inbox.ts'

// Source plugins interact with dsh-superagent exclusively through the `SourceHost` service interface.
declare module '@deepseek-ai/cordis' { interface Context { orchestrator: SourceHost } }
const now = (): string => new Date().toISOString()

/** Settings blocks whose values differ; an external declarative change advances their revisions so a stale panel reloads. */
function changedBlocks(from: SettingsValue, to: SettingsValue): SettingsSave[] {
  const blocks: SettingsSave[] = []
  if (JSON.stringify(from.paused) !== JSON.stringify(to.paused)) blocks.push('pause')
  for (const block of ['policy', 'eval', 'executor', 'chatRouter'] as const) {
    if (JSON.stringify(from[block]) !== JSON.stringify(to[block])) blocks.push(block)
  }
  for (const id of new Set([...Object.keys(from.sources), ...Object.keys(to.sources)])) {
    if (JSON.stringify(from.sources[id]) !== JSON.stringify(to.sources[id])) blocks.push(`source:${id}`)
  }
  return blocks
}

/** How long a shutdown waits for effect handlers before continuing without them. */
const DRAIN_STOP_MS = 30_000

/**
 * Composition root of dsh-superagent that connects `Store`, `Setup`, `Engine`, `SourceRegistry`, `Effects`, `Outbox`, `Passes`, `Sessions`, `Settings`, `Prompts`, `DshExecutor`, and `MasterAssessor`.
 * Exposes the `SourceHost` service on the Cordis context for source plugins and coordinates startup, setup checks, HTTP route registration, and graceful shutdown.
 * Locks the state directory before opening SQLite so concurrent processes cannot corrupt or double-migrate state.
 */
export class Runtime extends Service implements SourceHost {
  readonly store: Store
  readonly setup: Setup
  readonly prompts: Prompts
  readonly effects: Effects
  readonly sources: SourceRegistry
  readonly commands: Commands
  readonly sessions: Sessions
  /** The live worker/subagent activity the panel reads; it only observes, and holds no Session of its own. */
  readonly monitor: Monitor
  /** The optional screen wall: captured only when the panel asks, kept in memory, and independent of Watchdog. */
  readonly screen: ScreenWall
  readonly settings: Settings
  readonly executor: DshExecutor
  readonly assessor: MasterAssessor
  readonly outbox: Outbox
  /** Created after the outbox; the executor reaches it through a closure, so its construction order does not matter. */
  private progressNotifier?: ProgressNotifier
  /** The pre-execute command policy and its approval ledger, shared by the executor and the main Session's tools. */
  readonly commandGate: CommandGate
  readonly engine: Engine
  readonly passes: Passes
  readonly ready: Promise<void>
  private readonly board = new HealthBoard()
  private readonly runtimeHealth = this.board.claim('runtime', { state: 'starting', detail: '' })
  readonly masterId: string
  private readonly sourceLinks = new TextCache(200_000)
  private readonly stopped = new AbortController()
  private readonly disposers: (() => void)[] = []
  /** Tickets a chief-of-staff chat dispatched, by the chat Session that must hear how they ended. */
  private readonly chatTickets = new Map<string, string>()
  private releaseLock?: () => Promise<void>
  private closingFlag = false
  /** Whether the declarative settings file is already watched; the watcher lives in `disposers`. */
  private declarativeWatched = false
  private stopping?: Promise<void>
  /** Every Router Session this process runs, in shard order; shard 0 is `masterId`. */
  private routerIdsValue: string[] = []
  /** Shard Router Sessions created so far; the master is always present. */
  private readonly routerSessions = new Set<string>()
  /** The `router` health entry, claimed once so a restart does not claim it twice. */
  private routerHealth?: ReturnType<HealthBoard['claim']>
  /** The Watchdog Session, which the external control loop prompts on a schedule. */
  readonly watchdogId!: string
  private watchdog?: WatchdogLoop
  /** The snapshot the last digest was built from, so an unchanged system costs no model turn. */
  private watchdogPrevious?: import('./watchdog.ts').WatchdogSnapshot
  /** The interval that publishes `instance-status.json` and the last content it wrote, so an unchanged system is only touched. */
  private statusTimer?: ReturnType<typeof setInterval>
  private statusText?: string
  private statusWarned = false
  /** This instance's own declarative settings file, when the machine configuration names one. */
  private readonly declarative?: DeclarativeWriteBack
  private readonly startedAt = new Date().toISOString()
  private readonly sourceDeps: SourceContextDeps
  private readonly toolHost: MainToolsHost & ExecutorToolsHost
  /** Non-zero while a main-Session tool is executing an Engine command, suppressing self-triggered domain event notices. */
  private quiet = 0
  constructor(ctx: Context, readonly machine: Machine, restart: () => void) {
    super(ctx, 'orchestrator')
    const runtime = this
    // Lock the state directory before opening the database so another process cannot migrate or write concurrently.
    mkdirSync(machine.stateDir, { recursive: true, mode: 0o700 })
    // A non-default instance that does not carry its state directory into the composition keeps DSH's shared roots,
    // so its sidebar lists the workspaces of other instances (docs/015 §5). Say it once, with the fix.
    const sharedRoots = dataHomeProblem(machine.stateDir)
    if (sharedRoots) ctx.logger.warn('dsh-superagent: %s', sharedRoots)
    const compromised = (error: Error) => { this.runtimeHealth.set({ state: 'error', detail: error.message }); this.stopped.abort() }
    const release = acquireStateLock(machine.stateDir, { onCompromised: compromised })
    this.releaseLock = async () => { release() }
    let opened: Store | undefined
    try {
      const report = (error: unknown) => { ctx.logger.warn('dsh-superagent: %s', String(error)) }
      const store = opened = this.store = new Store(join(machine.stateDir, 'orchestrator.sqlite'), report)
      // Panel saves go back into this instance's own file; without one, they stay in the store, which is per instance anyway.
      this.declarative = machine.configPath ? new DeclarativeWriteBack(machine.configPath) : undefined
      const setup = this.setup = new Setup({ context: ctx, machine, lifetime: this.lifetime, restart })
      const githubId = () => instancesOf(store.settings(), 'github')[0]
      const deployed = () => setup.configured()
        ? environmentOf({ deployment: setup.deployment, sources: this.sources, settings: store.settings() }) : undefined
      const feishu = () => setup.configured() && !!setup.deployment.feishu
      const prompts = this.prompts = new Prompts(store, () => machine.promptMaxChars.get(), deployed, feishu)
      const masterId = this.masterId = store.get(KV.runtime.masterId) ?? `orchestrator-${key(machine.stateDir)}`
      // Router Sessions: the master, plus one per shard when the operator asked for sharding (article §2.1).
      this.routerIdsValue = shardSessionIds(masterId, store.settings().executor.routerShards)
      // A Session of its own, outside the Router: the external control loop of the official design (article §6).
      this.watchdogId = `watchdog-${key(machine.stateDir)}`
      store.set(KV.runtime.masterId, masterId)
      const commands = this.commands = new Commands(() => setup.deployment, setup.commandEnvironment, this.lifetime)
      const board = this.board
      const effects = this.effects = new Effects(store, board)
      const sources = this.sources = new SourceRegistry(() => store.settings(), board, kind => {
        // Sync source member lists once startup completes when a source plugin loads dynamically.
        if (kind.policy?.sync) void this.ready?.then(() => this.settings.syncable().includes(kind.kind) ? this.settings.sync(kind.kind) : undefined)
          .catch(() => { /* sync() records its failure in health. */ })
        return () => {}
      })
      const links: LinkHost = { store, links: this.sourceLinks, commands, sources, lifetime: this.lifetime }
      const link = (trigger: Trigger, signal?: AbortSignal) => sourceLink(links, trigger, signal)
      const environment = (ticket: Ticket) => this.ticketEnvironment(ticket)
      const resources: ResourceHost = { store, pages: new TextCache(4_000_000), prompts, commands, masterId, context: ctx,
        promptVersion: id => this.sessions.promptVersion(id), mayRead: (id, revision) => this.sessions.mayRead(id, revision),
        feishuPageSize: () => feishuSettings(sources).readPageSize, sourceLink: link }
      // The chat chief of staff writes ordinary inbox files, so dispatching uses the exact same Trigger → Ticket →
      // isolated worker Session path as a dropped .md. Nothing about it depends on a fixed main-chat session id.
      const chatInboxRoot = (): string => {
        const inbox = sources.instances().find(instance => (instance.kind ?? instance.id) === 'inbox' && instance.enabled)
        if (!inbox) throw new Error('No enabled local inbox Source: turn it on under Settings → Source before using the chat chief of staff.')
        const config = (inbox.config ?? {}) as { inboxDir?: string; actor?: string; pollSeconds?: number }
        return inboxDir({ stateDir: machine.stateDir }, { inboxDir: config.inboxDir ?? '', actor: config.actor ?? 'local',
          pollSeconds: config.pollSeconds ?? 10 })
      }
      const chatRouter: ChatRouterHost = {
        settings: () => store.settings().chatRouter,
        // The roster is read on every model request, so a panel save changes the next turn without a restart.
        prompt: () => CHAT_ROUTER_PROMPT + rosterOf(store.settings().chatRouter),
        tools: agent => chatRouterTools({
          submit: async (title, request, context, name, role) => this.dispatchChatTask(agent.id, title, request, context, name, role),
          status: async () => ({ tickets: store.tickets.list().slice(0, 20).map(ticketCard) }),
          answer: async (ticketId, text) => { this.engine.note(ticketId, text); return { noted: true } },
        }),
      }
      const sessions = this.sessions = new Sessions({ context: ctx, store, prompts, effects, health: board.claim('models'), masterId,
        routerIds: () => this.routerIdsValue,

        lifetime: this.lifetime,
        closing: () => this.closing(), environment,
        tools: (agent, ticket) => ticket ? executorTools(this.toolHost, ticket) : mainTools(this.toolHost, agent),
        chatRouter })
      // The panel's live view of worker Sessions and their subagents. A Ticket the store dropped is not shown; a live
      // one gets its title from the same store the rest of the panel reads.
      this.monitor = new Monitor({ context: ctx, ticket: id => {
        const ticket = store.tickets.get(id)
        return ticket ? { title: ticket.title, open: liveTicket(ticket) } : undefined
      } })
      this.screen = new ScreenWall()
      const policyChanged: EngineForSettings['policyChanged'] = (from, to, effects) => { this.engine.policyChanged(from, to, effects) }
      this.settings = new Settings({ store, sources, engine: { policyChanged }, health: board, context: ctx, lifetime: this.lifetime, sessions,
        sourceHost: this, setup, requestPass: () => { this.passes.request() }, declarative: this.declarative })
      const audit = new CommandAudit(commandAuditFile(this.machine.stateDir))
      const approvals = new Approvals({ file: approvalsFile(this.machine.stateDir), audit })
      this.commandGate = new CommandGate({ settings: () => store.settings(), audit, approvals })
      const verification = new Verification({ store, gate: this.commandGate,
        run: (argv, cwd, signal) => runAsWorker(ctx.subprocess, argv, cwd, AbortSignal.any([signal, this.lifetime]), undefined, true) })
      this.executor = new DshExecutor({ context: ctx, get engine() { return runtime.engine }, store, effects, health: board.claim('worker'), machine,
        lifetime: this.lifetime, sessions, closing: () => this.closing(), paused: () => this.paused(), environment, sourceLink: link,
        repliedTo: trigger => repliedTo({ store, sources }, trigger),
        progress: (ticketId, line) => { this.progressNotifier?.update(ticketId, line) },
        audit, commandGate: this.commandGate })
      this.assessor = new MasterAssessor({ get engine() { return runtime.engine }, commands, get deployment() { return setup.deployment }, effects,
        settings: () => store.settings(), paused: () => this.paused(), threadContext: trigger => sources.threadContext(trigger),
        deliver: async (id, text, thread) => {
          const target = this.routerFor(thread)
          await this.ensureRouterSession(target)
          await sessions.prompt(target, id, text, 'steer')
        },
        candidateCard: candidate => candidateCard(links, candidate) })
      const outbox = this.outbox = new Outbox({ store, effects, sources, commands, paused: () => this.paused() })
      this.progressNotifier = new ProgressNotifier({ store, outbox })
      const { assessor, executor } = this
      const policy = () => settingsPolicy(store.settings(), sources)
      const engine = this.engine = new Engine({ repo: store, scope: sources, policy, assessor, executor,
        outbox, prepareTicket: (ticket, outcome) => executor.prepare(ticket, outcome), emit: event => {
          // Notify the main Session only about domain events it did not initiate itself.
          const notice = this.quiet ? undefined : eventNotice(event, id => store.tickets.get(id))
          if (notice) sessions.notify(...notice)
          // A person's message that reached an open ticket is the ticket's; the main Session hears of it in the same transaction,
          // and of one for an ended ticket once it resumes, unless it routed the message there itself.
          const followed = !this.quiet && (event.type === 'trigger.received' || event.type === 'ticket.resumed' || event.type === 'trigger.followup')
          const followup = followed ? followupNotice(store, sources, event.data.triggerId) : undefined
          if (followup) sessions.relay(followup.id, followup.text)
          // Notify the ticket's conversations whenever it ends via a pull request.
          const ended = event.type === 'ticket.ended' ? store.tickets.get(event.data.ticketId) : undefined
          // A chief-of-staff task reports back to the chat that dispatched it, not to the Router Session.
          if (event.type === 'ticket.ended') this.reportToChat(event.data.ticketId, event.data.outcome, ended, sessions)
          if (ended && setup.configured()) {
            const request = store.triggers.get(ended.origin.triggerId)?.text ?? ''
            for (const message of pullEndNotices(ended, request, setup.deploymentFor(ended.channels[0]?.source).repository)) outbox.send(message)
          }
        } })
      // Update the `evals` health entry on every pass if an evaluation failed as unavailable within the last hour.
      const evals = board.claim('evals', { state: 'ready', detail: 'No unavailable Eval in the last hour' })
      const evaluateDue = () => { engine.evaluateDue(); evals.set(evalsHealth(store)) }
      const passes = this.passes = new Passes({ engine: { receive: trigger => engine.receive(trigger), evaluateDue }, effects,
        health: this.runtimeHealth, lifetime: this.lifetime, configured: () => setup.configured(), closing: () => this.closing() })
      const commandsFor = (instance?: string) => instance === undefined || instance === (githubId() ?? 'github')
        ? commands
        : new Commands(() => setup.deploymentFor(instance), setup.commandEnvironment, this.lifetime)
      this.sourceDeps = { store, engine, outbox, commands, commandsFor, sources, get ready() { return runtime.ready },
        get deployment() { return setup.deployment }, deploymentFor: instance => setup.deploymentFor(instance),
        configured: () => setup.configured(),
        get setupProblem() { return setup.problem }, problemFor: instance => setup.problemFor(instance),
        get feishuProblem() { return setup.feishuProblem }, receive: trigger => passes.receive(trigger) }
      this.toolHost = { context: ctx, engine, store, prompts, sessions, settings: this.settings, assessor, resources, commandGate: this.commandGate, verification,
        retryTicket: (ticketId, retryKey) => this.retryTicket(ticketId, retryKey),
        get github() { return runtime.context({ kind: 'github', health: ['github'] }) },
        requestPass: () => { passes.request() }, sendReplies: () => outbox.sent(),
        quietly: run => { this.quiet++; try { return run() } finally { this.quiet-- } } }
      this.ready = this.initialize()
      // The cross-instance viewer reads this file instead of opening our database, so start publishing before the
      // asynchronous startup finishes: an instance waiting for setup is exactly one an operator wants to see.
      this.publishStatus('starting')
      this.statusTimer = setInterval(() => { this.publishStatus('running') }, INSTANCE_STATUS_INTERVAL_MS)
      this.statusTimer.unref?.()
      // Mode A reply files are the bridge back to the main chat that dispatched a task: only a bounded brief is sent.
      // `queue`, not `steer`: a chat that dispatched and then finished its turn is idle, and steer only reaches a
      // running turn - the brief was silently dropped for exactly the normal "dispatch, wait, hear back" sequence.
      const briefs = new ChatReplyWatcher(chatInboxRoot, async (sessionId, text) => {
        try { await sessions.prompt(sessionId, `chat-brief:${key(text)}`, text, 'queue') }
        catch { /* The main chat may have been closed; the reply itself stays archived under done/. */ }
      })
      const briefTimer = setInterval(() => {
        if (store.settings().chatRouter.reply.mode === 'brief') void briefs.tick().catch(() => {})
      }, 5000)
      briefTimer.unref?.()
      this.disposers.push(() => clearInterval(briefTimer))
    } catch (error) {
      // Release the database and state lock if initialization fails so an in-process restart can reacquire them.
      try { opened?.close() } finally { release() }
      throw error
    }
  }
  get health(): Readonly<Record<string, Health>> { return this.board.all }
  /** Aborted when dsh-superagent stops or loses its state directory lock, cancelling running reads and subprocesses. */
  get lifetime(): AbortSignal { return this.stopped.signal }
  context(kind: { kind: string; health: readonly string[] }, instance?: string): SourceContext { return sourceContextOf(this.sourceDeps, kind, instance) }
  /** Resolved deployment; throws while waiting for setup (`!configured()`). */
  get deployment(): Deployment { return this.setup.deployment }
  configured(): boolean { return this.setup.configured() }
  get setupProblem(): SetupProblem | undefined { return this.setup.problem }
  /** Why the Feishu bot is unavailable even though the Feishu Source configures a CLI. */
  get feishuProblem(): SetupProblem | undefined { return this.setup.feishuProblem }
  links(): LinkTarget {
    const resolved = this.setup.configured() ? this.setup.deployment : undefined
    const links = resolved ? { repository: resolved.repository, ...(resolved.feishu ? { feishu: resolved.feishu } : {}) } : {}
    return channel => this.sources.link(channel, links)
  }
  ticketEnvironment(ticket: Ticket): Variable[] {
    const trigger = sourceTrigger(this, ticket)
    const { setup: { deployment }, sources } = this
    // The variables follow the ticket's own Source, so a ticket from the second repository carries that repository.
    return ticketEnvironment({ deployment: this.setup.deploymentFor(ticket.channels[0]?.source), sources, settings: this.store.settings(), ticket, ...trigger ? { trigger } : {} })
  }
  /**
   * Hand a chief-of-staff task straight to the Engine: an explicit Trigger accepted at once. Dispatch therefore never
   * depends on the Router Session (which may be unavailable) and the worker still gets its own Session.
   *
   * A named team role is validated before anything is created: an unknown id throws, so the tool reports a failed task
   * instead of quietly dispatching to a default worker. The role travels on the Trigger's meta — never on the Ticket —
   * which keeps `src/core/**` byte-identical to upstream while the worker Session still reads it.
   */
  private dispatchChatTask(sessionId: string, title: string, request: string, context?: string, name?: string, role?: string): DispatchedTask {
    const at = new Date().toISOString()
    const settings = this.store.settings().chatRouter
    const profile = role === undefined ? undefined : teamRole(settings, role)
    if (role !== undefined && profile === undefined) {
      const known = settings.team.roles.map(item => item.id).join(', ')
      throw new Error(`Unknown team role "${role}"; this deployment configures: ${known || 'no roles'}. Dispatch without a role or use a listed id.`)
    }
    const text = context?.trim()
      ? `${request.trim()}\n\n## Context from the dispatching conversation\n${context.trim()}`
      : request.trim()
    const trigger: Trigger = {
      id: key('chat-trigger', sessionId, title, text, at),
      source: 'inbox',
      // One Thread per dispatch, not per chat: a Thread the chat already used carries its earlier Ticket as the
      // owner of follow-ups, so a second dispatch on it would be attached to that (even ended) Ticket instead of
      // starting a new one.
      threads: [{ source: 'inbox', id: key('chat-thread', sessionId, at) }],
      actor: { source: 'inbox', id: 'local' },
      human: true,
      addressed: 'direct',
      at,
      text,
      meta: { title, chatSession: sessionId, dispatchedBy: 'chat-router',
        ...(profile ? { role: profile.id, roleName: profile.name } : {}) },
    }
    const result = this.engine.receive(trigger)
    if (result !== 'stored') return { triggerId: trigger.id, result }
    // Accepting a ticket requires a worktree name: its Executor parses `outcome.name` and throws on an empty or
    // Chinese one before any worker starts, so a dispatch without a legal name still gets a generated one.
    const legal = /^[a-z]+(?:-[a-z0-9]+){0,3}$/
    const worktreeName = name !== undefined && name.length <= 32 && legal.test(name)
      ? name
      : `task-${Date.now().toString(36)}`
    const decision = this.engine.decide(trigger.id, { kind: 'accept', title, scope: title, name: worktreeName,
      reason: 'Dispatched from a chief-of-staff chat' })
    if (decision.ticketId) this.chatTickets.set(decision.ticketId, sessionId)
    return { triggerId: trigger.id, ...(decision.ticketId ? { ticketId: decision.ticketId } : {}), result }
  }
  /**
   * Report a dispatched task's ending back to the chat that dispatched it, as a bounded brief. The worker's own
   * transcript stays in its Session; the chat gets the outcome and the report summary, so it never has to poll.
   */
  private reportToChat(ticketId: string, outcome: string, ticket: Ticket | undefined, sessions: Sessions): void {
    // The in-memory map covers the common case; a restart between dispatch and end falls back to the persisted
    // Trigger, whose meta carries the dispatching chat's session id.
    const chatSession = (this.chatTickets.get(ticketId)
      ?? (ticket !== undefined ? this.store.triggers.get(ticket.origin.triggerId)?.meta.chatSession : undefined)) as string | undefined
    if (!chatSession) return
    this.chatTickets.delete(ticketId)
    const summary = ticket?.assignments.at(-1)?.report?.summary?.trim()
    const text = summary
      ? `Task ${ticketId} ended (${outcome}):\n${briefOf(summary, 400)}`
      : `Task ${ticketId} ended (${outcome}) without a report.`
    // `queue`, not `steer`: a chat that dispatched and then finished its turn is idle, and steer only reaches a
    // running turn — the brief was silently dropped for exactly the normal "dispatch, wait, hear back" sequence.
    void sessions.prompt(chatSession, `chat-brief:${ticketId}`, text, 'queue')
      .catch(error => { console.warn('dsh-superagent: cannot deliver the task brief', error) })
  }
  checkSetup(): void { this.setup.check() }
  receive(trigger: Trigger): ReceiveResult { return this.passes.receive(trigger) }
  retryTicket(ticketId: string, retryKey?: string): { ticket: Ticket; retryId: string; assignmentId: string; reused: boolean } {
    if (retryKey !== undefined && !RETRY_KEY_PATTERN.test(retryKey)) throw new Error('Invalid retry idempotency key')
    if (retryKey !== undefined) {
      const previous = this.store.get(KV.executor.retry(ticketId, retryKey))
      const ticket = this.store.tickets.get(ticketId)
      if (previous && ticket) return { ticket, retryId: previous.retryId, assignmentId: previous.assignmentId, reused: true }
    }
    return this.store.atomic(() => {
      const ticket = this.engine.retryTicket(ticketId)
      const assignment = latestAssignment(ticket)!
      const retryId = key('ticket-retry', ticketId, assignment.id)
      if (retryKey !== undefined) this.store.set(KV.executor.retry(ticketId, retryKey), { retryId, assignmentId: assignment.id, at: new Date().toISOString() })
      return { ticket, retryId, assignmentId: assignment.id, reused: false }
    })
  }
  idle(): Promise<void> { return this.passes.idle() }
  pump(): Promise<boolean> { return this.passes.pump() }
  sendReplies(): Promise<void> { return this.outbox.sent() }
  private closing(): boolean { return this.closingFlag }
  /** Hold evaluation, dispatch, and outbound delivery while paused or awaiting setup; sources still record incoming triggers. */
  private paused(): boolean { return !this.setup.configured() || this.store.settings().paused }
  private async initialize(): Promise<void> {
    // Register management HTTP routes before setup completes so operators can fix setup problems in the UI.
    this.disposers.push(registerHttp(this.ctx, this.httpHost()))
    this.applyDeclarativeSettings()
    if (!await this.setup.run(this.store.settings())) {
      this.runtimeHealth.set({ ...health('paused', 'setupPending'), at: now() })
      return
    }
    this.sessions.install()
    this.monitor.install()
    this.executor.install()
    await this.sessions.ensure(this.masterId, this.machine.stateDir, 'dsh-superagent orchestrator', 'orchestrator')
    this.reportRouterHealth()
    for (const id of this.settings.syncable()) await this.settings.sync(id).catch(() => { /* sync() records its failure in health. */ })
    // If stop() was called while awaiting setup, session creation, or policy sync, do not start background loops.
    if (this.closing()) return
    this.executor.resume()
    this.passes.start()
    await this.startWatchdog()
    this.effects.start()
    this.runtimeHealth.set({ state: 'ready', detail: 'Orchestrator is ready', at: now() })
  }
  /**
   * Apply the declarative settings file the machine configuration names, so Sources, Policy, Execution and Prompts
   * can live in version control. JSON and YAML are both accepted and both end in the same validation, chosen by the
   * file extension. A malformed file is logged and ignored: a typo must not stop the service, and the panel keeps
   * showing the settings that were already stored.
   *
   * The file is watched from the first apply on, so saving an edit is enough: no service restart, no panel trip.
   * Only a change to the set of Source instances still costs one restart, because a Source's polling loop is mounted
   * with the plugin and cannot be added or removed underneath a running pass.
   */
  private applyDeclarativeSettings(): void {
    const configured = this.machine.configPath
    if (!configured) return
    if (!this.declarativeWatched) {
      this.declarativeWatched = true
      const watcher = watchDeclarative(declarativeFileNames(configured), () => {
        if (this.closing()) return
        this.ctx.logger.info('dsh-superagent: %s changed; re-applying the declarative settings', configured)
        this.applyDeclarativeSettings()
      })
      this.disposers.push(() => { watcher.close() })
    }
    // The extension of the file that exists picks the reader: `.yaml`/`.yml` or JSON. The configured name wins when
    // several formats exist side by side.
    const path = resolveDeclarativePath(configured)
    if (path !== configured) this.ctx.logger.info('dsh-superagent: using %s for the configured %s', path, configured)
    const current = this.store.settings()
    // Remember the state we are about to apply, so a later panel save can tell an external edit from its own write.
    this.declarative?.observe()
    const result = loadDeclarative(path, current)
    if ('error' in result) { this.ctx.logger.warn('dsh-superagent: %s', result.error); return }
    if (JSON.stringify(result.settings) === JSON.stringify(current)) return
    const before = instancesOf(current, 'github').join(',')
    const after = instancesOf(result.settings, 'github').join(',')
    this.store.atomic(() => {
      this.store.saveSettings(result.settings, { source: 'internal', policyVersion: '', policyChanged: false, notified: [] })
      // An external edit is a settings change: advance each affected block's revision so a panel showing older values
      // has to reload before saving instead of silently reverting the edit.
      for (const block of changedBlocks(current, result.settings)) this.store.bumpBlock(block)
    })
    this.ctx.logger.info('dsh-superagent: applied the declarative settings in %s', path)
    // A Source's polling loop is started when its plugin mounts, which happens before this file is applied. A changed set
    // of instances therefore needs one restart, exactly like a changed account: otherwise a Source added here would be
    // listed but never poll, and one removed here would keep polling.
    if (before !== after) {
      this.ctx.logger.info('dsh-superagent: the declarative settings changed the Source instances (%s -> %s); restarting to mount them', before, after)
      this.setup.restart()
    }
  }
  /**
   * Creates one Router shard Session the first time a delivery needs it. Eager provisioning was removed: an idle shard
   * Session appears in the UI, DSH's own preset selection can take it over, and DSH refuses a preset change after the
   * Session's first turn — leaving a Session that is not ours to manage.
   */
  private async ensureRouterSession(id: string): Promise<void> {
    if (id === this.masterId || this.routerSessions.has(id)) return
    const index = this.routerIdsValue.indexOf(id)
    // Reserve before the await: two assessments hashing to one uncreated shard would otherwise each call
    // sessions.ensure for it, and the loser fails its candidate card on a session-already-exists error.
    this.routerSessions.add(id)
    try {
      await this.sessions.ensure(id, this.machine.stateDir, `dsh-superagent orchestrator shard ${index}`, 'orchestrator')
    } catch (error) { this.routerSessions.delete(id); throw error }
    this.reportRouterHealth()
  }
  /** The Router Session that owns a Thread: the master while sharding is off, else the shard the Thread hashes to. */
  private routerFor(thread?: string): string {
    return triggerSessionId(thread ? { thread } : {}, this.masterId, this.routerIdsValue.length)
  }
  /** Reports how many Router Sessions serve this instance, so a sharded deployment is visible in health. */
  private reportRouterHealth(): void {
    const count = this.routerIdsValue.length
    try {
      this.routerHealth ??= this.board.claim('router', { state: 'ready', detail: '' })
      const live = count === 1 ? 1 : this.routerSessions.size + 1
      this.routerHealth.set({ state: 'ready', detail: count === 1 ? 'one Router Session'
        : `${live} of ${count} Router Sessions (sharded by Thread; a shard starts on its first delivery)` })
    } catch (error) { this.ctx.logger.warn('dsh-superagent could not report Router health: %s', String(error)) }
  }
  /**
   * Ensure the Watchdog Session and start its loop. It is deliberately outside the Router: it receives no Triggers,
   * takes no work, and cannot answer people — it only observes and intervenes.
   */
  private async startWatchdog(): Promise<void> {
    const minutes = this.store.settings().executor.watchdogMinutes
    if (minutes <= 0) return
    try {
      await this.sessions.ensure(this.watchdogId, this.machine.stateDir, 'dsh-superagent watchdog', 'worker')
    } catch (error) {
      this.ctx.logger.warn('dsh-superagent could not create its watchdog Session: %s', String(error))
      return
    }
    const loop = new WatchdogLoop({
      everyMinutes: () => this.store.settings().executor.watchdogMinutes,
      digest: () => {
        const next = this.watchdogSnapshot()
        // Silence is the point: with nothing changed, nothing unhealthy, no new stall and no standing instruction,
        // the control loop must not spend a model turn. An empty digest means this tick says nothing.
        const executor = this.store.settings().executor
        if (!watchdogDue(this.watchdogPrevious, next, executor.watchdogStallMinutes)) return ''
        this.watchdogPrevious = next
        return watchdogDigest(next, executor.watchdogMinutes)
      },
      deliver: async text => {
        const settings = this.store.settings()
        await this.sessions.prompt(this.watchdogId, `watchdog-${Date.now()}`, text, 'queue', undefined,
          () => { void settings })
      },
      log: message => this.ctx.logger.warn('dsh-superagent: %s', message),
    })
    this.watchdog = loop
    loop.start()
    this.ctx.logger.info('dsh-superagent watchdog: every %d min', minutes)
  }
  /** What the system believes is happening, as the digest words it. */
  private watchdogSnapshot() {
    const now = Date.now()
    const open = this.store.tickets.open()
    const tickets = open.map(ticket => ({
      id: ticket.id,
      title: ticket.title,
      states: assignmentStates(ticket),
      quietMinutes: quietMinutes(ticket.updatedAt, now),
      stalled: false,
    }))
    const stalled = stalledIds(tickets, this.store.settings().executor.watchdogStallMinutes)
    for (const ticket of tickets) ticket.stalled = stalled.has(ticket.id)
    // Only Tickets with subagents, so an empty tree adds no line and no "everything is quiet" noise.
    const agents = this.monitor.view(now).workers.filter(worker => worker.open && worker.subagents.length > 0).map(worker => ({
      ticketId: worker.ticketId,
      title: worker.title,
      subagents: worker.subagents.map(agent => ({
        id: agent.id,
        status: agent.status,
        quietMinutes: agent.quietMinutes,
        tool: agent.tool,
        stalled: agent.status === 'running' && agent.quietMinutes >= this.store.settings().executor.watchdogStallMinutes,
      })),
    }))
    return {
      tickets,
      agents,
      running: tickets.reduce((sum, ticket) => sum + ticket.states.filter(state => state === 'running').length, 0),
      // The digest's queued is the executorLoad definition - waiting for a slot, not merely open - so a ticket
      // waiting for a person does not read as queue pressure the Watchdog model would intervene on.
      queued: open.filter(queuedForSlot).length,
      maxWorkers: this.store.settings().executor.maxWorkers,
      problems: watchdogProblems(this.board.all),
      apiBase: `http://127.0.0.1:${process.env.DSH_SUPERAGENT_WATCHDOG_API_PORT ?? 3082}/orchestrator/api`,
      paused: this.store.settings().paused,
      guidance: this.store.settings().executor.watchdogGuidance,
    }
  }
  /**
   * Publishes what other instances' viewers may read. Content is rewritten only when it changes; otherwise the mtime
   * is touched, which is the heartbeat the viewer measures. Nothing here feeds a Watchdog decision — the snapshot is
   * only summarised (counts, no titles) and the loop's own schedule is reported as it already stands.
   */
  private publishStatus(state: InstanceStatus['state']): void {
    try {
      const settings = this.store.settings()
      const snapshot = this.watchdogSnapshot()
      const status: InstanceStatus = {
        schema: INSTANCE_STATUS_SCHEMA,
        name: process.env.SUPERAGENT_INSTANCE || null,
        pid: process.pid,
        startedAt: this.startedAt,
        writtenAt: new Date().toISOString(),
        state,
        health: this.board.all,
        load: { ...executorLoad(this.store, this.executor.activeCount()), maxWorkers: settings.executor.maxWorkers },
        paused: this.paused(),
        setup: { configured: this.setup.configured(), problem: this.setupProblem
          ? { place: this.setupProblem.place, code: this.setupProblem.code, detail: this.setupProblem.detail } : null },
        watchdog: { everyMinutes: settings.executor.watchdogMinutes, stallMinutes: settings.executor.watchdogStallMinutes,
          lastTickAt: this.watchdog?.lastTickAt ?? null },
        tickets: { open: snapshot.tickets.length, stalled: snapshot.tickets.filter(ticket => ticket.stalled).length },
        configPath: this.machine.configPath ?? null,
      }
      const content = JSON.stringify({ ...status, writtenAt: '' })
      if (content === this.statusText) { touchInstanceStatus(this.machine.stateDir); return }
      writeInstanceStatus(this.machine.stateDir, status)
      this.statusText = content
    } catch (error) {
      // One warning per process: a state directory that cannot hold the file must not flood the log every interval.
      if (!this.statusWarned) {
        this.statusWarned = true
        this.ctx.logger.warn('dsh-superagent could not publish its instance status: %s', String(error))
      }
    }
  }
  private httpHost(): HttpHost {
    const runtime = this
    const { store, sources, prompts, sessions, settings, engine, executor, health, machine, masterId, ready, sourceLinks, setup, passes } = this
    return { store, sources, prompts, sessions, settings, engine, executor, health, machine, masterId, ready, sourceLinks, monitor: this.monitor,
      screen: this.screen,
      retryTicket: (ticketId, retryKey) => this.retryTicket(ticketId, retryKey),
      get deployment() { return setup.deployment },
      get setupProblem() { return setup.problem }, get feishuProblem() { return setup.feishuProblem },
      configured: () => setup.configured(), links: () => runtime.links(), ticketEnvironment: ticket => runtime.ticketEnvironment(ticket),
      checkSetup: () => { setup.check() }, requestPass: () => { passes.request() }, models: () => this.ctx.sessionController.modelCatalog() }
  }
  /** Idempotent stop; concurrent or repeated calls share the same shutdown promise. */
  stop(): Promise<void> { return this.stopping ??= this.shutdown() }
  private async shutdown(): Promise<void> {
    if (this.statusTimer) clearInterval(this.statusTimer)
    this.statusTimer = undefined
    this.publishStatus('stopping')
    this.closingFlag = true; const passes = this.passes.stop(); this.stopped.abort()
    try {
      this.assessor.stop()
      // The workers' turns stop with the tickets'; the Router shards and the Watchdog Session end their turns too,
      // so a fiber restart does not leave an old shard finishing a turn beside the new instance.
      const ids = [...new Set([...this.routerIdsValue, ...(this.watchdogId ? [this.watchdogId] : []),
        ...this.store.tickets.list().map(ticket => workerSessionId(ticket.id))])]
      const agents = ids.map(id => this.ctx.agents.get(id as SessionId)).filter((agent): agent is Agent => agent !== undefined)
      for (const agent of agents) agent.cancel({ kind: 'user' }, { keepInbox: true })
      // A handler that ignores the abort signal must not hold the state directory lock hostage: give the drain a
      // deadline, then keep shutting down and say what was left behind.
      const drained = await until(Promise.allSettled([passes, this.effects.drain(), ...agents.map(agent => agent.whenIdle())]), undefined, DRAIN_STOP_MS)
      if (drained === false) this.ctx.logger.warn('dsh-superagent shutdown: a handler ignored its stop signal for %d s; continuing without it', DRAIN_STOP_MS / 1000)
      // The workers' jobs and subagents stop too: their ends would start worker turns without the tool limits released below.
      this.watchdog?.stop()
      await this.executor.shutdown()
      this.executor.dispose()
      this.monitor.dispose()
      this.screen.dispose()
      this.sessions.dispose()
      for (const dispose of this.disposers.reverse()) dispose()
      await this.ctx.sessionPersistence.flush()
    } finally {
      // Close the database before releasing the directory lock so another process cannot open the database mid-write; a compromised lock may already be released.
      this.setup.restore()
      try { this.store.close() } finally {
        const unreleased = (error: unknown) => { this.ctx.logger.warn('dsh-superagent could not release its state directory lock: %s',
          String(error)) }
        await this.releaseLock?.().catch(unreleased)
      }
    }
  }
}
