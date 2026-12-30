// @vitest-environment jsdom
// The screen wall stays off until asked, then shows one card per display from GET monitor/screen.
import { expect, it } from 'vitest'
import { zh } from '../src/client/locales.ts'
import { all, click, mount, tab, text, usePanel } from './fixtures/panel.tsx'
import { server } from './fixtures/panel-server.ts'

usePanel()
it('starts on demand and shows each display as a data URL', async () => {
  server.screen = { supported: true, capturing: false, at: '2026-12-13T00:10:00.000Z', frames: [{
    name: 'display-0.jpg', label: 'Display 1', width: 1280, height: 720, data: Buffer.from('jpeg').toString('base64') }] }
  await mount()
  await click(tab(zh['tab.monitor']))
  expect(text()).toContain(zh['screenTitle'])
  expect(text()).toContain(zh['screenStart'])
  expect(server.requests.some(request => request.path === 'monitor/screen')).toBe(false)

  await click(zh['screenStart'])
  expect(text()).toContain('Display 1')
  expect(all('img').at(-1)?.getAttribute('src')).toBe(`data:image/jpeg;base64,${Buffer.from('jpeg').toString('base64')}`)
  expect(server.requests.some(request => request.path === 'monitor/screen')).toBe(true)

  await click(zh['screenStop'])
  expect(text()).toContain(zh['screenOff'])
})
