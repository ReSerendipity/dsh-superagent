// The Watchdog digest: what the external control loop is told, and what it is asked to judge (article §6).
import { expect, it, vi } from 'vitest'
import { WatchdogLoop, assignmentStates, quietMinutes, stalledIds, watchdogChanged, watchdogDigest, watchdogDue, watchdogProblems, type WatchdogSnapshot } from '../src/app/watchdog.ts'

const snapshot = {
  tickets: [{ id: 't1', title: 'Add a Getting started section', states: ['running'], quietMinutes: 42, stalled: false }],
  running: 1,
  queued: 1,
  maxWorkers: 3,
  problems: [{ part: 'github:b', state: 'error', detail: '1 consecutive failed polls' }],
  apiBase: 'http://127.0.0.1:3082/orchestrator/api',
  paused: false,
}

it('reports a Ticket\'s subagents, their last tool and a stall, and wakes on a new stall but not on quiet time alone', () => {
  const agents: NonNullable<WatchdogSnapshot['agents']> = [{ ticketId: 't1', title: 'Add a Getting started section',
    subagents: [{ id: 'child-1', status: 'running', quietMinutes: 12, tool: 'bash', stalled: false }] }]
  const worker = agents[0]!, sub = worker.subagents[0]!
  const withAgents = { ...snapshot, agents }
  expect(watchdogDigest(withAgents, 30)).toContain('child-1 — running on bash, quiet for 12 min')
  expect(watchdogDigest(withAgents, 30)).toContain('GET monitor')

  // Quiet minutes advancing every tick is not news: the same subagent, quieter, stays silent.
  const quieter = { ...withAgents, agents: [{ ...worker, subagents: [{ ...sub, quietMinutes: 30 }] }] }
  expect(watchdogChanged(withAgents, quieter, 45)).toBe(false)
  // A subagent that crosses the stall threshold is news once, then stays quiet.
  const stalled = { ...withAgents, agents: [{ ...worker, subagents: [{ ...sub, stalled: true }] }] }
  expect(watchdogChanged(withAgents, stalled, 45)).toBe(true)
  expect(watchdogChanged(stalled, stalled, 45)).toBe(false)
})

it('states what the system believes, with the quiet time it needs to judge progress', () => {
  const text = watchdogDigest(snapshot, 30)
  expect(text).toContain('every 30 min')
  expect(text).toContain('1/3 running, 1 queued')
  expect(text).toContain('t1 "Add a Getting started section" — running, quiet for 42 min')
  expect(text).toContain('github:b: error — 1 consecutive failed polls')
  // The Watchdog is outside the Router: it must not take work or answer people.
  expect(text).toContain('You are not the Router')
  // It acts through the local management API, whose header the digest restates.
  expect(text).toContain('x-orchestrator-request: 1')
  expect(text).toContain('http://127.0.0.1:3082/orchestrator/api')
})

it('asks for silence when everything is healthy, so the loop costs no attention by default', () => {
  const text = watchdogDigest({ ...snapshot, tickets: [], queued: 0, running: 0, problems: [], paused: true }, 30)
  expect(text).toContain('No open Tickets')
  expect(text).toContain('Every health part is ready')
  expect(text).toContain('processing paused')
  expect(text).toContain('Stay quiet when everything is healthy')
})

it('reports the runtime first and derives the pieces the digest reads from a Ticket', () => {
  expect(watchdogProblems({
    launch: { state: 'ready', detail: '' },
    runtime: { state: 'paused', detail: 'Waiting for the deployment check' },
    github: { state: 'error', detail: 'boom' },
  }).map(problem => problem.part)).toEqual(['runtime', 'github'])

  const ticket = { assignments: [{ state: 'running' }, { state: 'ended' }] } as Parameters<typeof assignmentStates>[0]
  expect(assignmentStates(ticket)).toEqual(['running', 'ended'])
  // A missing or future timestamp never counts as quiet.
  expect(quietMinutes(undefined, Date.now())).toBe(0)
  expect(quietMinutes(new Date(Date.now() - 90 * 60_000).toISOString(), Date.now())).toBeCloseTo(90, 0)
})

const ticket = (id: string, states: string[], quietMinutes: number) => ({ id, title: id, states, quietMinutes, stalled: false })

it('marks a running Ticket as stalled only after the threshold, and treats a new stall as news', () => {
  const running = [ticket('t1', ['running'], 50)]
  expect([...stalledIds(running, 45)]).toEqual(['t1'])
  expect([...stalledIds(running, 90)]).toEqual([])
  // A queued Ticket counts too; an ended one never does.
  expect([...stalledIds([ticket('t2', ['queued'], 60), ticket('t3', ['ended'], 600)], 45)]).toEqual(['t2'])

  const before = { ...snapshot, tickets: [], running: 0, queued: 0, problems: [] }
  const stalledNow = { ...before, tickets: [{ ...ticket('t1', ['running'], 50), stalled: true }], running: 1, queued: 1 }
  expect(watchdogChanged(before, stalledNow, 45)).toBe(true)
  // Still stalled and otherwise unchanged is not news: no model turn is spent on it.
  expect(watchdogChanged(stalledNow, stalledNow, 45)).toBe(false)
})

it('stays silent when nothing changed and speaks for an unhealthy part or a standing instruction', () => {
  const quiet = { ...snapshot, tickets: [], running: 0, queued: 0, problems: [] }
  expect(watchdogDue(quiet, quiet, 45)).toBe(false)
  expect(watchdogDue(undefined, quiet, 45)).toBe(true)
  expect(watchdogDue(quiet, { ...quiet, problems: [{ part: 'runtime', state: 'error', detail: 'boom' }] }, 45)).toBe(true)
  expect(watchdogDue(quiet, { ...quiet, guidance: 'prefer small PRs' }, 45)).toBe(true)
  // The same instruction every tick is not news: an idle system must cost no model turn.
  expect(watchdogDue({ ...quiet, guidance: 'prefer small PRs' }, { ...quiet, guidance: 'prefer small PRs' }, 45)).toBe(false)
  expect(watchdogDigest({ ...snapshot, guidance: 'prefer small PRs' }, 30)).toContain('Standing instruction from the operator')
})

it('re-arms its timer when the cadence changes, and starts a loop that began while the cadence was off', async () => {
  vi.useFakeTimers()
  try {
    let every = 0
    const delivered: number[] = []
    const loop = new WatchdogLoop({ everyMinutes: () => every, digest: () => 'digest', deliver: async () => { delivered.push(delivered.length) }, log: () => {} })
    // A start while the cadence is off arms nothing; turning it on later still starts the loop.
    loop.start()
    await vi.advanceTimersByTimeAsync(120 * 60_000)
    expect(delivered).toEqual([])
    every = 15
    loop.start()
    await vi.advanceTimersByTimeAsync(15 * 60_000)
    expect(delivered).toEqual([0])
    // A cadence change takes effect from the next tick without a restart.
    every = 45
    await loop.tick()
    expect(delivered).toEqual([0, 1])
    await vi.advanceTimersByTimeAsync(15 * 60_000)
    expect(delivered).toEqual([0, 1])
    await vi.advanceTimersByTimeAsync(30 * 60_000)
    expect(delivered).toEqual([0, 1, 2])
    loop.stop()
  } finally { vi.useRealTimers() }
})
