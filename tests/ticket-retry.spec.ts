import { afterEach, expect, it, vi } from 'vitest'
import { key } from '../src/core/index.ts'
import { KV } from '../src/kv.ts'
import { Commands } from '../src/infra/commands.ts'
import { pollRound } from '../src/sources/github.ts'
import { startRuntime, type Host, feishu } from './fixtures/host.ts'

let h: Host | undefined
afterEach(async () => { await h?.stop(); h = undefined })

it('runs a GitHub issue through accept, failure, idempotent retry and one result reply', async () => {
  h = await startRuntime()
  const now = Date.now()
  const issue = {
    id: 12, number: 12, title: 'Fix the login regression', body: '@agent-bot Please fix the login regression.',
    user: { login: 'alice', type: 'User' }, state: 'open', created_at: new Date(now - 30_000).toISOString(),
    updated_at: new Date(now - 30_000).toISOString(), html_url: 'https://github.com/acme/widgets/issues/12',
  }
  const notification = { repository: { full_name: 'acme/widgets' },
    subject: { url: 'https://api.github.com/repos/acme/widgets/issues/12' } }
  h.runtime.store.set(KV.github.since, new Date(now - 60_000).toISOString())
  vi.mocked(Commands.prototype.run).mockImplementation(async (_program, args) => {
    if (args[0] === 'api' && String(args[1]).includes('notifications?')) {
      return `HTTP/2.0 200 OK\r\nX-Poll-Interval: 60\r\n\r\n${JSON.stringify([notification])}`
    }
    return '{"ok":true,"data":{}}'
  })
  vi.mocked(Commands.prototype.gh).mockImplementation(async args => {
    const path = String(args[1] ?? '')
    if (path === 'user') return { login: 'agent-bot' }
    if (path === 'repos/acme/widgets') return { default_branch: 'master' }
    if (path === 'repos/acme/widgets/issues/12') return issue
    if (path.startsWith('repos/acme/widgets/issues/12/comments')) {
      return args.includes('--method') ? { id: 900, body: 'reply', user: { login: 'agent-bot' } } : [[]]
    }
    return {}
  })

  await pollRound(h.runtime.context({ kind: 'github', health: ['github'] }))
  await h.runtime.idle()
  const triggerId = key('github-issue', '12')
  expect(h.runtime.store.triggers.get(triggerId)).toMatchObject({ source: 'github', human: true, addressed: 'mention' })
  expect(h.candidates()).toContain(triggerId)

  const accepted = await h.route({ kind: 'accept', trigger_id: triggerId, title: 'Fix login regression',
    worktree_name: 'fix-login-regression', acknowledgement: '收到，修复登录回归。' })
  const ticketId = (accepted.ticket as { ticket_id: string }).ticket_id
  const sessionId = `worker-${ticketId}`
  await h.runtime.idle()
  expect(h.runtime.store.tickets.get(ticketId)!.assignments).toHaveLength(1)
  expect(h.runtime.store.replyStatus(key('ack', triggerId))).toBe('sent')

  await h.runTool(sessionId, 'orchestrator_report', { state: 'failed', summary: 'The verification command failed.' })
  await h.runtime.idle()
  expect(await h.api('POST', `tickets/${ticketId}/retry`, undefined, { 'idempotency-key': 'bad key' })).toMatchObject({ status: 400 })
  expect(h.runtime.store.tickets.get(ticketId)!.assignments).toHaveLength(1)

  const retryKey = 'github-12-retry-1'
  const first = await h.api('POST', `tickets/${ticketId}/retry`, undefined, { 'idempotency-key': retryKey })
  expect(first).toMatchObject({ status: 200, body: { retried: true, reused: false, retry_id: expect.any(String), assignment_id: expect.any(String) } })
  await h.runtime.idle()
  expect(h.runtime.store.tickets.get(ticketId)!.assignments).toHaveLength(2)
  expect(h.runtime.store.get(KV.executor.retry(ticketId, retryKey))).toMatchObject({
    retryId: first.body.retry_id, assignmentId: first.body.assignment_id,
  })

  const replay = await h.api('POST', `tickets/${ticketId}/retry`, undefined, { 'idempotency-key': retryKey })
  expect(replay).toEqual({ status: 200, body: { ...first.body, reused: true } })
  expect(h.runtime.store.tickets.get(ticketId)!.assignments).toHaveLength(2)
  expect(await h.api('POST', `tickets/${ticketId}/retry`, undefined, { 'idempotency-key': 'github-12-retry-2' }))
    .toMatchObject({ status: 400, body: { code: 'notRetryable' } })
  expect(h.runtime.store.tickets.get(ticketId)!.assignments).toHaveLength(2)

  await h.runTool(sessionId, 'orchestrator_report', { state: 'ready', summary: 'Fixed and verified.' })
  const text = '已修复并验证。'
  await h.runTool(h.runtime.masterId, 'orchestrator_reply', { ticket_id: ticketId, purpose: 'result', text })
  await h.runTool(h.runtime.masterId, 'orchestrator_reply', { ticket_id: ticketId, purpose: 'result', text })
  const marker = `<!-- dsh-superagent:${key('reply', ticketId, text)} -->`
  const posts = vi.mocked(Commands.prototype.gh).mock.calls.filter(([args]) => args.includes('--method') && args.includes('POST')
    && String(args.at(-1)).includes(marker))
  expect(posts).toHaveLength(1)
  const ended = h.runtime.store.tickets.get(ticketId)!
  expect(ended.ended?.outcome).toBe('completed')
  expect(ended.assignments.map(assignment => assignment.endedReason)).toEqual(['retried', undefined])
  expect(ended.assignments.at(-1)?.report?.state).toBe('ready')
})

it('keeps an unread note in the worker inbox across retry', async () => {
  h = await startRuntime()
  const { ticket, sessionId } = await h.acceptedTicket(feishu('1', '@bot 修复重试回归'))
  const note = 'The other ticket changed the shared schema.'
  h.runtime.engine.note(ticket.id, note)
  await h.runtime.idle()
  const agent = h.agents.get(sessionId)!
  expect(agent.inbox.nextStep.some(message => message.content.some(block => block.type === 'text' && block.text.includes(note)))).toBe(true)
  await h.runTool(sessionId, 'orchestrator_report', { state: 'failed', summary: 'The build failed.' })
  await h.runTool(h.runtime.masterId, 'orchestrator_ticket_retry', { ticket_id: ticket.id })
  await h.runtime.idle()
  expect(agent.inbox.nextStep.some(message => message.content.some(block => block.type === 'text' && block.text.includes(note)))).toBe(true)
  expect(h.deliveries.mock.calls.filter(([call]) => call.sessionId === sessionId && call.text.includes(note))).toHaveLength(1)
  expect(h.runtime.store.tickets.get(ticket.id)!.assignments).toHaveLength(2)
})

it('replays a main Session retry key without creating another assignment', async () => {
  h = await startRuntime()
  const { ticket, sessionId } = await h.acceptedTicket(feishu('1', '@bot 修复重试回归'))
  await h.runTool(sessionId, 'orchestrator_report', { state: 'failed', summary: 'The build failed.' })
  const first = await h.runTool(h.runtime.masterId, 'orchestrator_ticket_retry', { ticket_id: ticket.id, retry_key: 'tool-retry-1' })
  expect(first).toMatchObject({ reused: false, retry_id: expect.any(String), ticket: { ticket_id: ticket.id } })
  await h.runtime.idle()
  const replay = await h.runTool(h.runtime.masterId, 'orchestrator_ticket_retry', { ticket_id: ticket.id, retry_key: 'tool-retry-1' })
  expect(replay).toMatchObject({ reused: true, retry_id: first.retry_id, ticket: { ticket_id: ticket.id } })
  expect(h.runtime.store.tickets.get(ticket.id)!.assignments).toHaveLength(2)
})
