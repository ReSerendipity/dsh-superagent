// The monitor fold: which Sessions count, how subagents find their Ticket, and what the panel reads (docs/012, docs/005).
import type { Session, SessionEvent } from '@deepseek-ai/dsh-session'
import { expect, it } from 'vitest'
import { MonitorState, toolDetail } from '../src/app/monitor.ts'
import { startRuntime } from './fixtures/host.ts'

const at = (minute: number): number => Date.parse('2026-12-13T00:00:00Z') + minute * 60_000
const session = (id: string, header: Record<string, unknown> = {}, events: readonly SessionEvent[] = []) =>
  ({ id, header: { createdAt: at(0), cwd: '/tmp', ...header }, snapshotEvents: () => events } as unknown as Session)
const event = (type: string, data: unknown, minute: number): SessionEvent => ({ type, data, time: at(minute) } as unknown as SessionEvent)
/** A store that knows one Ticket, t1, and nothing else. */
const ticket = (open = true) => (id: string) => id === 't1' ? { title: 'Fix the login', open } : undefined

it('groups a worker and its nested subagents under their Ticket, deepest last', () => {
  const worker = session('worker-t1')
  const child = session('sub-1', { parentSession: 'worker-t1', delegationDepth: 1, origin: 'subagent' })
  const grandchild = session('sub-2', { parentSession: 'sub-1', origin: 'subagent' })
  const state = new MonitorState(id => [worker, child, grandchild].find(item => item.id === id))
  state.seen({ id: 'worker-t1', status: 'running', session: worker })
  state.seen({ id: 'sub-1', status: 'running', session: child })
  state.seen({ id: 'sub-2', status: 'idle', session: grandchild })

  const [view] = state.view(ticket(), at(5)).workers
  expect(view?.ticketId).toBe('t1')
  expect(view?.title).toBe('Fix the login')
  expect(view?.status).toBe('running')
  // The grandchild has no delegation depth on its header, so its parent's depth is the fallback.
  expect(view?.subagents.map(agent => [agent.id, agent.depth])).toEqual([['sub-1', 1], ['sub-2', 2]])
})

it('folds tool calls, results, turns and assistant text into one record, and keeps the last error visible', () => {
  const worker = session('worker-t1')
  const state = new MonitorState()
  state.seen({ id: 'worker-t1', status: 'running', session: worker })
  state.observe(worker, event('turn/start', { turn: 1 }, 1))
  state.observe(worker, event('tool/call', { turn: 1, step: 1, name: 'bash', arguments: '{"command":"pnpm test"}' }, 2))
  state.observe(worker, event('tool/result', { turn: 1, step: 1, message: { isError: false } }, 3))
  state.observe(worker, event('assistant/message', { turn: 1, step: 1,
    message: { role: 'assistant', content: [{ type: 'text', text: 'Tests pass.' }] } }, 4))
  state.observe(worker, event('tool/call', { turn: 1, step: 2, name: 'bash', arguments: '{"command":"exit 1"}' }, 5))
  state.observe(worker, event('tool/result', { turn: 1, step: 2, message: { isError: true },
    error: { name: 'ShellError', code: 'exit', reason: 'exit 1' } }, 6))

  const [view] = state.view(ticket(), at(10)).workers
  expect(view?.tool).toBe('bash')
  expect(view?.detail).toBe('exit 1')
  expect(view?.note).toBe('Tests pass.')
  expect(view?.turns).toBe(1)
  expect(view?.tools).toBe(2)
  expect(view?.quietMinutes).toBe(4)
})

it('seeds a Session first seen mid-run, then counts only the events that follow', () => {
  const earlier = [
    event('turn/start', { turn: 3 }, 1),
    event('tool/call', { turn: 3, step: 1, name: 'read', arguments: '{"path":"a.ts"}' }, 2),
    event('tool/result', { turn: 3, step: 1, message: { isError: false } }, 3),
  ]
  const worker = session('worker-t1', {}, earlier)
  const state = new MonitorState()
  state.seen({ id: 'worker-t1', status: 'running', session: worker })
  state.observe(worker, event('tool/call', { turn: 3, step: 2, name: 'bash', arguments: '{"command":"ls"}' }, 4))

  const [view] = state.view(ticket(), at(10)).workers
  expect(view?.turns).toBe(3)
  expect(view?.tools).toBe(2)
  expect(view?.tool).toBe('bash')
})

it('does not seed a record a live event already reached, which would count that event twice', () => {
  const call = event('tool/call', { turn: 1, step: 1, name: 'bash', arguments: '{"command":"ls"}' }, 1)
  const worker = session('worker-t1', {}, [call])
  const state = new MonitorState()
  state.observe(worker, call)
  state.seen({ id: 'worker-t1', status: 'running', session: worker })
  expect(state.view(ticket(), at(5)).workers[0]?.tools).toBe(1)
})

it('ignores the Router, the Watchdog and chat Sessions, and drops a disposed worker with its children', () => {
  const router = session('orchestrator-abc')
  const worker = session('worker-t1')
  const child = session('sub-1', { parentSession: 'worker-t1', delegationDepth: 1 })
  const state = new MonitorState(id => [router, worker, child].find(item => item.id === id))
  state.seen({ id: 'orchestrator-abc', status: 'running', session: router })
  state.observe(router, event('tool/call', { turn: 1, step: 1, name: 'bash', arguments: '{}' }, 1))
  state.seen({ id: 'worker-t1', status: 'running', session: worker })
  state.seen({ id: 'sub-1', status: 'running', session: child })
  expect(state.view(ticket(), at(5)).workers).toHaveLength(1)

  state.disposed('worker-t1')
  expect(state.view(ticket(), at(5)).workers).toEqual([])
})

it('skips a worker whose Ticket the store no longer has, and reports whether a kept one is still open', () => {
  const worker = session('worker-t1')
  const state = new MonitorState()
  state.seen({ id: 'worker-t1', status: 'idle', session: worker })
  expect(state.view(() => undefined, at(5)).workers).toEqual([])

  const [ended] = state.view(ticket(false), at(5)).workers
  expect(ended?.open).toBe(false)
  // Never a status change and no event: the record is as old as the Session header says.
  expect(ended?.quietMinutes).toBe(5)
})

it('reads the telling field of a tool call and clips what it cannot parse', () => {
  expect(toolDetail('{"description":"Run tests","command":"pnpm test"}')).toBe('Run tests')
  expect(toolDetail('{"command":"pnpm test"}')).toBe('pnpm test')
  expect(toolDetail('{"path":"src/a.ts"}')).toBe('src/a.ts')
  expect(toolDetail('not json')).toBe('not json')
  expect(toolDetail(JSON.stringify({ command: 'x'.repeat(300) }))).toHaveLength(160)
})

it('serves the snapshot at GET monitor', async () => {
  const host = await startRuntime()
  try {
    const { status, body } = await host.api('GET', 'monitor')
    expect(status).toBe(200)
    expect(body).toEqual({ at: expect.any(String), workers: [] })
  } finally { await host.stop() }
})
