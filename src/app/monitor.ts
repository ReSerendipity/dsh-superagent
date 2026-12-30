/**
 * The live view of worker Sessions and the subagents they spawn (docs/012, docs/005).
 *
 * DSH already narrates everything a Session does through `session/event`, and an `agent/created` for every agent it mounts.
 * This module folds those events into one small record per worker Session, grouped by Ticket, so the panel can answer
 * "what is each worker and subagent doing, and how long has it been quiet" without replaying Session logs. It observes
 * only: it never prompts, steers or takes work, and a Host that has no `agents.list` (an in-memory test host) still works.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Session, SessionEvent, SessionId } from '@deepseek-ai/dsh-session'

/** A Session's identity, borrowed header and log, which is all an activity record derives from. */
type SessionLike = Pick<Session, 'id' | 'header' | 'snapshotEvents'>

/** One worker or subagent, as the monitor remembers it. Not serialized: the panel reads {@link MonitorView}. */
export interface AgentActivity {
  id: string
  parentId?: string | undefined
  ticketId?: string | undefined
  /** 0 for the worker Session; 1 for its subagents, and so on. */
  depth: number
  status: 'idle' | 'running'
  createdAt: string
  lastActivityAt: string
  event?: string | undefined
  tool?: string | undefined
  /** The latest tool's arguments, flattened and clipped. */
  detail?: string | undefined
  /** The latest assistant text, flattened and clipped. */
  note?: string | undefined
  toolFailed?: boolean | undefined
  turns: number
  tools: number
  error?: string | undefined
  /** Whether the log was already folded in, so a second `agent/created` does not count its tools twice. */
  seeded?: boolean | undefined
  /** Whether a live event already reached this record; seeding then would count that event twice. */
  observed?: boolean | undefined
}

/** What the panel shows for a subagent. */
export interface MonitorAgentView {
  id: string
  status: 'idle' | 'running'
  depth: number
  quietMinutes: number
  tool?: string | undefined
  detail?: string | undefined
  note?: string | undefined
  turns: number
  tools: number
  error?: string | undefined
}

/** What the panel shows for a worker Session, with its subagents as children. */
export interface MonitorWorkerView {
  ticketId: string
  title: string
  open: boolean
  status: 'idle' | 'running'
  quietMinutes: number
  tool?: string | undefined
  detail?: string | undefined
  note?: string | undefined
  turns: number
  tools: number
  error?: string | undefined
  subagents: MonitorAgentView[]
}

/** The monitor's answer to `GET monitor`; `at` lets a poller tell a fresh snapshot from a cached one. */
export interface MonitorView {
  at: string
  workers: MonitorWorkerView[]
}

const MAX_DETAIL = 160
/** How many recent events seed a record first seen mid-run; enough for the last tool, note and turn. */
const SEED_EVENTS = 200
/** A subagent chain deeper than this is treated as broken rather than walked forever. */
const MAX_DEPTH = 8

/** Flatten and clip one line for the panel; the panel clamps only whole paragraphs, not tool arguments. */
export function clipText(text: string, max = MAX_DETAIL): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

/** The most telling field of a tool's JSON arguments: a shell command, a path, a search, a subagent's task. */
export function toolDetail(args: string): string {
  let value: unknown
  try { value = JSON.parse(args) } catch { return clipText(args) }
  if (typeof value === 'string') return clipText(value)
  if (value === null || typeof value !== 'object') return clipText(args)
  const record = value as Record<string, unknown>
  for (const key of ['description', 'command', 'path', 'file_path', 'pattern', 'query', 'url', 'prompt', 'task']) {
    const candidate = record[key]
    if (typeof candidate === 'string' && candidate.trim()) return clipText(candidate)
  }
  return clipText(args)
}

/** The status of a DSH agent, independent of the host's richer Agent type. */
type AgentStatus = 'idle' | 'running'

/**
 * The event fold behind {@link Monitor}. Kept free of Context so the rules — which Session counts, how a subagent finds
 * its Ticket, what a quiet time means — are testable on plain objects.
 */
export class MonitorState {
  private readonly agents = new Map<string, AgentActivity>()

  /** @param lookup - resolves a Session this fold has not seen, such as a subagent's parent during startup. */
  constructor(private readonly lookup: (id: string) => SessionLike | undefined = () => undefined) {}

  /** Note an agent DSH just created, seeding it from its Session log when the monitor started mid-run. */
  seen(agent: { id: string | SessionId; status: AgentStatus; session?: SessionLike | undefined }): void {
    const record = this.ensure(String(agent.id), agent.session)
    if (!record) return
    // Seed after the status change, so a seeded record's last activity stays the last event, not "just now".
    if (record.status !== agent.status) this.status(String(agent.id), agent.status)
    if (!record.seeded && !record.observed) {
      record.seeded = true
      if (agent.session) this.seed(record, agent.session)
    }
  }

  /** Fold one Session event. Sessions outside the worker tree are ignored on first sight and cheap afterwards. */
  observe(session: SessionLike, event: SessionEvent): void {
    const record = this.ensure(String(session.id), session)
    if (!record) return
    record.observed = true
    this.apply(record, event, true)
  }

  /** DSH said an agent changed status; the transition is activity, so a worker that just went idle is not "quiet". */
  status(id: string | SessionId, status: AgentStatus): void {
    const record = this.agents.get(String(id))
    if (!record || record.status === status) return
    record.status = status
    record.lastActivityAt = new Date().toISOString()
  }

  /** An agent error is part of its visible state; the status event that follows still decides whether it is running. */
  failed(id: string | SessionId, error: unknown): void {
    const record = this.agents.get(String(id))
    if (!record) return
    record.error = clipText(error instanceof Error ? error.message : String(error), 400)
    record.lastActivityAt = new Date().toISOString()
  }

  /** A disposed agent leaves the tree, and so do its descendants: DSH disposes them with it. */
  disposed(id: string | SessionId): void {
    const key = String(id)
    for (const [childId, child] of [...this.agents]) if (child.parentId === key) this.disposed(childId)
    this.agents.delete(key)
  }

  /** Group live records by Ticket, with the worker above its subagents; Tickets the store no longer has are skipped. */
  view(ticket: (id: string) => { title: string; open: boolean } | undefined, now = Date.now()): MonitorView {
    const workers: MonitorWorkerView[] = []
    for (const record of this.agents.values()) {
      if (record.depth !== 0 || record.ticketId === undefined) continue
      const known = ticket(record.ticketId)
      if (!known) continue
      workers.push({
        ticketId: record.ticketId,
        title: known.title,
        open: known.open,
        ...this.brief(record, now),
        subagents: [...this.agents.values()]
          .filter(child => child.ticketId === record.ticketId && child.depth > 0)
          .sort((a, b) => a.depth - b.depth || date(b.lastActivityAt) - date(a.lastActivityAt))
          .map(child => ({ id: child.id, depth: child.depth, ...this.brief(child, now) })),
      })
    }
    workers.sort((a, b) => Number(b.status === 'running') - Number(a.status === 'running')
      || Number(b.open) - Number(a.open) || b.quietMinutes - a.quietMinutes)
    return { at: new Date(now).toISOString(), workers }
  }

  private brief(record: AgentActivity, now: number): Omit<MonitorAgentView, 'id' | 'depth'> {
    return {
      status: record.status,
      quietMinutes: Math.max(0, Math.round((now - date(record.lastActivityAt)) / 60_000)),
      tool: record.tool,
      detail: record.detail,
      note: record.note,
      turns: record.turns,
      tools: record.tools,
      error: record.error,
    }
  }

  /** Find or create the record of a Session that belongs to a worker tree; undefined for everything else. */
  private ensure(id: string, session?: SessionLike): AgentActivity | undefined {
    const known = this.agents.get(id)
    if (known) return known
    const header = session?.header ?? this.lookup(id)?.header
    const workerId = id.startsWith('worker-') ? id : header?.parentSession === undefined ? undefined : this.workerOf(String(header.parentSession))
    // Chat routers, the main Session, the Watchdog and this plugin's own agents are not worker work.
    if (workerId === undefined) return undefined
    const ticketId = workerId.slice('worker-'.length)
    const parentId = header?.parentSession === undefined ? undefined : String(header.parentSession)
    const parent = parentId === undefined ? undefined : this.agents.get(parentId)
    const depth = id === workerId ? 0 : header?.delegationDepth ?? (parent?.depth ?? 0) + 1
    if (depth > MAX_DEPTH) return undefined
    const createdAt = new Date(header?.createdAt !== undefined && Number.isFinite(header.createdAt) ? header.createdAt : Date.now()).toISOString()
    const record: AgentActivity = { id, parentId, ticketId, depth, status: 'idle', createdAt, lastActivityAt: createdAt, turns: 0, tools: 0 }
    this.agents.set(id, record)
    return record
  }

  /** The worker Session above an agent, walking at most {@link MAX_DEPTH} parents. */
  private workerOf(id: string): string | undefined {
    let current: string | undefined = id
    const seen = new Set<string>()
    for (let level = 0; current !== undefined && level < MAX_DEPTH && !seen.has(current); level++) {
      if (current.startsWith('worker-')) return current
      seen.add(current)
      const known: AgentActivity | undefined = this.agents.get(current)
      const header: Session['header'] | undefined = known === undefined ? this.lookup(current)?.header : undefined
      const parent: string | undefined = known?.parentId ?? (header?.parentSession === undefined ? undefined : String(header.parentSession))
      current = parent
    }
    return undefined
  }

  /** Initialize the last tool, note and turn from the tail of a Session log; a long log is not replayed for counters. */
  private seed(record: AgentActivity, session: SessionLike): void {
    const events = session.snapshotEvents().slice(-SEED_EVENTS)
    for (const event of events) this.apply(record, event, false)
    const last = events.at(-1)
    if (last !== undefined) record.lastActivityAt = instant(last).toISOString()
  }

  /** Fold one event. `live` marks an event just observed, which advances the activity clock. */
  private apply(record: AgentActivity, event: SessionEvent, live: boolean): void {
    if (live) record.lastActivityAt = instant(event).toISOString()
    record.event = event.type
    switch (event.type) {
      case 'turn/start':
        record.turns = Math.max(record.turns, event.data.turn)
        // A new turn is a fresh attempt; the previous turn's error stays in the Session log, not in this live badge.
        record.error = undefined
        break
      case 'tool/call':
        record.tool = event.data.name
        record.detail = toolDetail(event.data.arguments)
        record.toolFailed = undefined
        record.tools++
        break
      case 'tool/result':
        record.toolFailed = event.data.message.isError === true
        if (record.toolFailed) record.detail = clipText(event.data.error?.reason ?? 'failed')
        break
      case 'assistant/message': {
        const text = event.data.message.content.filter(block => block.type === 'text').map(block => block.text).join(' ')
        if (text.trim()) record.note = clipText(text)
        break
      }
      case 'user/message':
        // A delivered input is not "work in progress"; it is the message the next turn will act on.
        break
      default:
        break
    }
  }
}

/** Milliseconds for an ISO instant, or zero when it is missing or unparsable. */
const date = (at: string): number => {
  const value = Date.parse(at)
  return Number.isFinite(value) ? value : 0
}

/** An event's own clock; a host fixture may emit a partial event, and a missing time must not throw. */
const instant = (event: SessionEvent): Date => new Date(Number.isFinite(event.time) ? event.time : Date.now())

/** The monitor the Runtime owns: subscribes to the host's events and answers the panel's snapshot. */
export class Monitor {
  readonly state: MonitorState
  private readonly disposers: (() => void)[] = []

  constructor(private readonly host: {
    context: Context
    /** The store's view of a Ticket, or undefined when the store no longer has one. */
    ticket: (id: string) => { title: string; open: boolean } | undefined
  }) {
    this.state = new MonitorState(id => host.context.agents.get(id as SessionId)?.session)
  }

  install(): void {
    const ctx = this.host.context
    this.disposers.push(ctx.on('agent/created', ({ agent }) => { this.state.seen(agent) }))
    this.disposers.push(ctx.on('session/event', (session, event) => { this.state.observe(session, event) }))
    this.disposers.push(ctx.on('agent/status', ({ agent, status }) => { this.state.status(agent.id, status) }))
    this.disposers.push(ctx.on('agent/error', ({ agent, error }) => { this.state.failed(agent.id, error) }))
    this.disposers.push(ctx.on('agent/disposed', ({ agent }) => { this.state.disposed(agent.id) }))
    // Resume happens after install, but a host that mounted an agent earlier still deserves a record. A test host's
    // `agents` is a plain Map without `list`, so the call is optional rather than assumed.
    const list = (ctx.agents as unknown as { list?: () => Agent[] }).list
    for (const agent of list?.call(ctx.agents) ?? []) this.state.seen(agent)
  }

  view(now = Date.now()): MonitorView {
    return this.state.view(this.host.ticket, now)
  }

  dispose(): void {
    for (const dispose of this.disposers.splice(0)) dispose()
  }
}
