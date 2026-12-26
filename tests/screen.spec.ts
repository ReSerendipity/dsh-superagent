// The screen wall's fold: throttled capture, base64 delivery, errors that keep the last good frame, and disposal.
import { expect, it, vi } from 'vitest'
import { ScreenWall, type CapturedFrame } from '../src/app/screen.ts'
import { startRuntime } from './fixtures/host.ts'

const frame = (text = 'jpeg'): CapturedFrame => ({ name: 'display-0.jpg', label: 'Display 1', width: 1280, height: 720,
  data: Buffer.from(text) })
const tick = () => new Promise(resolve => setTimeout(resolve, 0))

it('captures at most once per interval and serialises the frame for the panel', async () => {
  const capture = vi.fn(async () => [frame()])
  const wall = new ScreenWall({ capture, intervalMs: 10_000 })

  const first = wall.view(1_000)
  expect(first).toMatchObject({ supported: true, capturing: true, frames: [] })
  await tick()

  const second = wall.view(2_000)
  expect(second.capturing).toBe(false)
  expect(second.frames).toEqual([{ name: 'display-0.jpg', label: 'Display 1', width: 1280, height: 720,
    data: Buffer.from('jpeg').toString('base64') }])
  expect(capture).toHaveBeenCalledTimes(1)

  // Five seconds later the panel still gets the cached frame; only the next ten-second boundary starts a capture.
  expect(wall.view(5_000).frames).toHaveLength(1)
  expect(capture).toHaveBeenCalledTimes(1)
  wall.view(11_000)
  expect(capture).toHaveBeenCalledTimes(2)
  wall.dispose()
})

it('keeps the last good frame when a later capture fails', async () => {
  let fail = false
  const capture = vi.fn(async () => {
    if (fail) throw new Error('the desktop is locked')
    return [frame()]
  })
  const wall = new ScreenWall({ capture, intervalMs: 10_000 })
  wall.view(0)
  await tick()
  expect(wall.view(0).frames).toHaveLength(1)

  fail = true
  wall.view(10_000)
  await tick()
  const failed = wall.view(10_000)
  expect(failed.error).toContain('the desktop is locked')
  expect(failed.frames).toHaveLength(1)
  wall.dispose()
})

it('ignores a capture that finishes after disposal', async () => {
  let resolve!: (frames: CapturedFrame[]) => void
  const capture = vi.fn(() => new Promise<CapturedFrame[]>(done => { resolve = done }))
  const wall = new ScreenWall({ capture, intervalMs: 0 })
  wall.view(0)
  wall.dispose()
  resolve([frame('late')])
  await tick()
  expect(wall.view(0).frames).toEqual([])
  expect(wall.view(0).capturing).toBe(false)
  expect(capture).toHaveBeenCalledTimes(1)
})

it('reports an unsupported platform without starting a capture', () => {
  const capture = vi.fn(async () => [frame()])
  const wall = new ScreenWall({ capture, supported: false })
  expect(wall.view(0)).toEqual({ supported: false, capturing: false, frames: [] })
  expect(capture).not.toHaveBeenCalled()
  wall.dispose()
})

it('serves the wall at GET monitor/screen', async () => {
  const host = await startRuntime()
  try {
    const expected = { supported: true, capturing: false, at: '2026-12-13T00:10:00.000Z', frames: [] }
    vi.spyOn(host.runtime.screen, 'view').mockReturnValue(expected)
    const { status, body } = await host.api('GET', 'monitor/screen')
    expect(status).toBe(200)
    expect(body).toEqual(expected)
  } finally { await host.stop() }
})
