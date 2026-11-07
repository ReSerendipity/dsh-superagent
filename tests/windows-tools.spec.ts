// Verifies the self-contained tools\ branch of the desktop shell's CLI preflight.
// Run with: `pnpm vitest run tests/windows-tools.spec.ts`
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

interface Found { dir: string; via: string }
type ResolveTool = (name: string, candidates: string[], options: { appRoot: string; whichDir: (name: string) => string | null }) => Found | null

const require = createRequire(import.meta.url)
const { resolveTool } = require('../windows-app/tool-resolve.js') as { resolveTool: ResolveTool }

// Every path is derived from a fresh temporary installation, so no machine detail leaks into the test.
const roots: string[] = []
async function installRoot(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-superagent-tools-'))
  roots.push(dir)
  return dir
}
afterEach(async () => {
  await Promise.all(roots.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

describe('self-contained tools', () => {
  it('prefers the installation tools\\git\\cmd over the copy on PATH', async () => {
    const install = await installRoot()
    const bundled = join(install, 'tools', 'git', 'cmd')
    const onPath = join(await installRoot(), 'git')
    await mkdir(bundled, { recursive: true })
    await mkdir(onPath, { recursive: true })
    await writeFile(join(bundled, 'git.exe'), 'bundled stub')
    await writeFile(join(onPath, 'git.exe'), 'system copy')

    const found = resolveTool('git', [bundled, onPath], { appRoot: install, whichDir: () => onPath })
    expect(found).toEqual({ dir: bundled, via: 'bundled tools' })
  })

  it('falls back to PATH when the installation has no tools\\ directory', async () => {
    const install = await installRoot()
    const onPath = join(await installRoot(), 'git')
    await mkdir(onPath, { recursive: true })
    await writeFile(join(onPath, 'git.exe'), 'system copy')

    const found = resolveTool('git', [join(install, 'tools', 'git', 'cmd')], { appRoot: install, whichDir: () => onPath })
    expect(found).toEqual({ dir: onPath, via: 'where git' })
  })

  it('does not treat a zero-byte tools\\ file as an executable', async () => {
    const install = await installRoot()
    const bundled = join(install, 'tools', 'git', 'cmd')
    const onPath = join(await installRoot(), 'git')
    await mkdir(bundled, { recursive: true })
    await mkdir(onPath, { recursive: true })
    await writeFile(join(bundled, 'git.exe'), '')
    await writeFile(join(onPath, 'git.exe'), 'system copy')

    const found = resolveTool('git', [bundled], { appRoot: install, whichDir: () => onPath })
    expect(found).toEqual({ dir: onPath, via: 'where git' })
  })
})
