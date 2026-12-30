/**
 * The optional screen wall behind the Monitor tab: a low-frequency still of the host desktop, captured only while the
 * panel asks for it. DSH's workers are terminal Sessions, not GUI processes, so this is the desktop a computer-use or
 * browser tool would act on; it is deliberately not presented as a per-Session framebuffer.
 *
 * No dependency is added for capture. Windows uses its own PowerShell + System.Drawing (all displays, downscaled), and
 * macOS/Linux use the platform's usual command-line capture tools. Frames live in memory only: they are never written to
 * the state directory, uploaded, or included in the Watchdog's snapshot.
 */
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** A captured still, still in memory; `data` is JPEG bytes. */
export interface CapturedFrame {
  name: string
  label: string
  width?: number | undefined
  height?: number | undefined
  data: Buffer
}

/** A frame as the panel receives it; base64 keeps the management API JSON-only and under the same-origin check. */
export interface ScreenFrameView {
  name: string
  label: string
  width?: number | undefined
  height?: number | undefined
  data: string
}

/** `GET monitor/screen`'s answer. `capturing` lets the panel say "first frame..." instead of "empty". */
export interface ScreenWallView {
  supported: boolean
  capturing: boolean
  at?: string | undefined
  error?: string | undefined
  frames: ScreenFrameView[]
}

export interface ScreenCaptureOptions {
  /** Longest edge, so a 4K display does not send a full-size JPEG through the loopback API every ten seconds. */
  maxWidth: number
  signal: AbortSignal
}

export type ScreenCapture = (options: ScreenCaptureOptions) => Promise<CapturedFrame[]>

export interface ScreenWallOptions {
  /** Test seam; the real adapter is picked from `process.platform`. */
  capture?: ScreenCapture
  /** Minimum time between captures. The panel polls every five seconds, so ten seconds avoids duplicate work. */
  intervalMs?: number
  maxWidth?: number
  /** Test seam; a platform with no adapter reports unsupported rather than failing repeatedly. */
  supported?: boolean
}

/** A capture failure with a message the panel can show as-is, rather than a raw command trace. */
export class ScreenCaptureError extends Error {
  constructor(message: string, readonly detail?: string) {
    super(message)
    this.name = 'ScreenCaptureError'
  }
}

const SUPPORTED = new Set<NodeJS.Platform>(['win32', 'darwin', 'linux'])
const MAX_CAPTURE_DETAIL = 400

/**
 * Owns the latest frames and the throttle. It is intentionally lazy: a `view()` starts a capture only when the panel
 * asked for one, and the first answer can therefore be `capturing: true` with no frames yet.
 */
export class ScreenWall {
  readonly supported: boolean
  private readonly capture: ScreenCapture
  private readonly intervalMs: number
  private readonly maxWidth: number
  private readonly abort = new AbortController()
  private frames: ScreenFrameView[] = []
  private at: string | undefined
  private error: string | undefined
  private lastAttempt = Number.NEGATIVE_INFINITY
  private capturing = false
  private disposed = false

  constructor(options: ScreenWallOptions = {}) {
    this.capture = options.capture ?? captureDesktop
    this.intervalMs = Math.max(0, options.intervalMs ?? 10_000)
    this.maxWidth = Math.max(320, Math.min(3840, options.maxWidth ?? 1280))
    this.supported = options.supported ?? (options.capture !== undefined || SUPPORTED.has(process.platform))
  }

  view(now = Date.now()): ScreenWallView {
    if (!this.disposed) this.maybeCapture(now)
    return {
      supported: this.supported,
      capturing: this.capturing,
      ...this.at === undefined ? {} : { at: this.at },
      ...this.error === undefined ? {} : { error: this.error },
      frames: this.frames,
    }
  }

  /** Stop an in-flight capture; a late result is ignored so a stopped Runtime cannot publish one last screen. */
  dispose(): void {
    this.disposed = true
    this.abort.abort()
  }

  private maybeCapture(now: number): void {
    if (!this.supported || this.capturing || now - this.lastAttempt < this.intervalMs) return
    this.lastAttempt = now
    this.capturing = true
    this.error = undefined
    void this.capture({ maxWidth: this.maxWidth, signal: this.abort.signal })
      .then(frames => {
        if (this.disposed) return
        if (frames.length === 0) throw new ScreenCaptureError('No display was captured')
        this.frames = frames.map(frame => ({
          name: frame.name,
          label: frame.label,
          ...frame.width === undefined ? {} : { width: frame.width },
          ...frame.height === undefined ? {} : { height: frame.height },
          data: frame.data.toString('base64'),
        }))
        this.at = new Date().toISOString()
      })
      .catch(error => {
        // A capture aborted by shutdown is not a failure the next panel visit should see.
        if (!this.disposed && !this.abort.signal.aborted) this.error = captureMessage(error)
      })
      .finally(() => { this.capturing = false })
  }
}

/** The platform adapter. Windows is the Tier 1 path; the other two are best-effort command fallbacks. */
async function captureDesktop({ maxWidth, signal }: ScreenCaptureOptions): Promise<CapturedFrame[]> {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-superagent-screen-'))
  try {
    if (process.platform === 'win32') return await captureWindows(directory, maxWidth, signal)
    if (process.platform === 'darwin') return await captureMac(directory, signal)
    if (process.platform === 'linux') return await captureLinux(directory, signal)
    throw new ScreenCaptureError(`Screen capture is not supported on ${process.platform}`)
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(() => { /* a leftover temp frame is not fatal */ })
  }
}

async function captureWindows(directory: string, maxWidth: number, signal: AbortSignal): Promise<CapturedFrame[]> {
  const executable = process.env.SystemRoot === undefined
    ? 'powershell.exe'
    : join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  try {
    await exec(executable, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', WINDOWS_SCRIPT], {
      env: { ...process.env, DSH_SCREENSHOT_DIR: directory, DSH_SCREENSHOT_MAX: String(maxWidth) },
      signal,
    })
  } catch (error) {
    const detail = errorText(error)
    if (/handle is invalid|invalid handle|The handle is invalid/i.test(detail)) {
      throw new ScreenCaptureError('Windows 处于锁屏或非交互桌面，无法抓屏；解锁后重试。', detail)
    }
    if (/access is denied|拒绝访问/i.test(detail)) {
      throw new ScreenCaptureError('Windows 拒绝了抓屏；请确认当前用户能访问桌面。', detail)
    }
    throw new ScreenCaptureError(`Windows 抓屏失败：${clip(detail)}`, detail)
  }
  const manifestFile = join(directory, 'manifest.json')
  let manifestText: string
  try {
    manifestText = await readFile(manifestFile, 'utf8')
  } catch (error) {
    throw new ScreenCaptureError(`Windows 抓屏结果无法读取：${clip(errorText(error))}`)
  }
  let manifest: unknown
  try {
    manifest = JSON.parse(manifestText.replace(/^\uFEFF/, ''))
  } catch {
    throw new ScreenCaptureError('Windows 抓屏结果格式不正确。')
  }
  const items = Array.isArray(manifest) ? manifest : [manifest]
  const frames: CapturedFrame[] = []
  for (const item of items) {
    if (item === null || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const name = record.name
    // The manifest is ours, but a path-shaped name is never worth trusting in a file read.
    if (typeof name !== 'string' || !/^display-\d+\.jpg$/.test(name)) continue
    const data = await readFile(join(directory, name)).catch(() => undefined)
    if (data === undefined || data.length === 0) continue
    frames.push({ name, label: typeof record.label === 'string' ? record.label : name,
      width: positive(record.width), height: positive(record.height), data })
  }
  if (frames.length === 0) throw new ScreenCaptureError('Windows 没有返回可用的屏幕画面。')
  return frames
}

async function captureMac(directory: string, signal: AbortSignal): Promise<CapturedFrame[]> {
  const file = join(directory, 'screen.jpg')
  try {
    await exec('/usr/sbin/screencapture', ['-x', '-t', 'jpg', file], { signal })
  } catch (error) {
    throw new ScreenCaptureError('macOS 抓屏失败：请在“系统设置 → 隐私与安全性 → 屏幕录制”中允许 DSH 或终端。', errorText(error))
  }
  const data = await readFile(file).catch(error => {
    throw new ScreenCaptureError(`macOS 抓屏结果无法读取：${clip(errorText(error))}`)
  })
  if (data.length === 0) throw new ScreenCaptureError('macOS 返回了空画面。')
  return [{ name: 'screen.jpg', label: 'Screen', data }]
}

async function captureLinux(directory: string, signal: AbortSignal): Promise<CapturedFrame[]> {
  const file = join(directory, 'screen.jpg')
  // Ordered from Wayland-native to X11 fallbacks; the first command that writes a non-empty file wins.
  const attempts: [string, string[]][] = [
    ['grim', [file]],
    ['gnome-screenshot', ['-f', file]],
    ['spectacle', ['-b', '-n', '-o', file]],
    ['scrot', ['-o', file]],
    ['import', ['-window', 'root', file]],
  ]
  let last: string | undefined
  for (const [command, args] of attempts) {
    try {
      await exec(command, args, { signal })
      const data = await readFile(file)
      if (data.length > 0) return [{ name: 'screen.jpg', label: 'Screen', data }]
      last = `${command} wrote an empty file`
    } catch (error) {
      if (signal.aborted) throw error
      last = `${command}: ${errorText(error)}`
    }
  }
  throw new ScreenCaptureError('Linux 抓屏失败：请安装 grim、gnome-screenshot、spectacle、scrot 或 ImageMagick。', last)
}

interface ExecOptions {
  env?: NodeJS.ProcessEnv | undefined
  signal: AbortSignal
  timeout?: number | undefined
}

/** `execFile` with stderr folded into the rejection, and a short deadline so a stuck capture tool cannot wedge a poll. */
function exec(file: string, args: string[], options: ExecOptions): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { env: options.env, signal: options.signal, timeout: options.timeout ?? 15_000,
      windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (!error) { resolve({ stdout: String(stdout), stderr: String(stderr) }); return }
      const detail = [error.message, String(stderr).trim()].filter(Boolean).join('\n')
      reject(new Error(detail))
    })
  })
}

function positive(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : undefined
}

function errorText(error: unknown): string {
  if (error instanceof ScreenCaptureError) return error.detail?.trim() || error.message
  return error instanceof Error ? error.message : String(error)
}

function captureMessage(error: unknown): string {
  return clip(error instanceof ScreenCaptureError ? error.message : errorText(error))
}

function clip(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > MAX_CAPTURE_DETAIL ? `${flat.slice(0, MAX_CAPTURE_DETAIL - 1)}…` : flat
}

/**
 * Windows PowerShell 5.1 is deliberate: `System.Windows.Forms` and `System.Drawing` are present there, while a trimmed
 * PowerShell 7 install may not carry the Windows Desktop assemblies. `SetProcessDPIAware` keeps a scaled display from
 * producing a cropped bitmap.
 */
const WINDOWS_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
try {
  Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public static class DshScreenDpi { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); }'
  [DshScreenDpi]::SetProcessDPIAware() | Out-Null
} catch {}
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$dir = $env:DSH_SCREENSHOT_DIR
$max = [int]$env:DSH_SCREENSHOT_MAX
if ([string]::IsNullOrWhiteSpace($dir)) { throw 'DSH_SCREENSHOT_DIR is missing' }
$screens = @([System.Windows.Forms.Screen]::AllScreens)
if ($screens.Count -eq 0) { throw 'No display is attached to this Windows session' }
$frames = @()
for ($i = 0; $i -lt $screens.Count; $i++) {
  $screen = $screens[$i]
  $bounds = $screen.Bounds
  if ($bounds.Width -le 0 -or $bounds.Height -le 0) { continue }
  $bitmap = New-Object -TypeName System.Drawing.Bitmap -ArgumentList $bounds.Width, $bounds.Height
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  try {
    $graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
    $scale = [Math]::Min(1.0, $max / [double]$bounds.Width)
    $width = [int][Math]::Max(1.0, [Math]::Round($bounds.Width * $scale))
    $height = [int][Math]::Max(1.0, [Math]::Round($bounds.Height * $scale))
    $thumb = New-Object -TypeName System.Drawing.Bitmap -ArgumentList $width, $height
    $canvas = [System.Drawing.Graphics]::FromImage($thumb)
    try {
      $canvas.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $canvas.DrawImage($bitmap, 0, 0, $width, $height)
      $name = "display-$i.jpg"
      $thumb.Save((Join-Path $dir $name), [System.Drawing.Imaging.ImageFormat]::Jpeg)
      $frames += [pscustomobject]@{ name = $name; label = "Display $($i + 1)"; width = $width; height = $height }
    } finally { $canvas.Dispose(); $thumb.Dispose() }
  } finally { $graphics.Dispose(); $bitmap.Dispose() }
}
if ($frames.Count -eq 0) { throw 'No display frame was saved' }
$frames | ConvertTo-Json -Compress | Set-Content -LiteralPath (Join-Path $dir 'manifest.json') -Encoding UTF8
`
