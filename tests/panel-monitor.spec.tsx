// @vitest-environment jsdom
// The Monitor tab: one card per live worker, with its subagents and their last activity.
import { expect, it } from 'vitest'
import { zh } from '../src/client/locales.ts'
import { usePanel, mount, click, tab, text } from './fixtures/panel.tsx'
import { server } from './fixtures/panel-server.ts'

usePanel()
it('shows each worker and its subagents, with the last tool and quiet time', async () => {
  server.monitor = { at: '2026-12-13T00:10:00.000Z', workers: [{ ticketId: 't1', title: 'Fix the login', open: true,
    status: 'running', quietMinutes: 2, tool: 'bash', detail: 'pnpm test', note: 'Running the suite', turns: 2, tools: 5,
    subagents: [{ id: 'child-1', depth: 1, status: 'running', quietMinutes: 1, tool: 'read', detail: 'src/a.ts', note: 'Reading the file',
      turns: 1, tools: 2 }] }] }
  await mount()
  await click(tab(zh['tab.monitor']))
  const page = text()
  expect(page).toContain('Fix the login')
  expect(page).toContain('child-1')
  expect(page).toContain('bash')
  expect(page).toContain('read')
  expect(page).toContain('安静 2 分钟')
})
