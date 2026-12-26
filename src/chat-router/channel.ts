/** Sends an archived inbox reply back to the main chat that dispatched the task, verbatim. */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { chatSessionFrom } from './submit.ts'

export type ChatReplySender = (sessionId: string, text: string) => Promise<void>

/**
 * A lightweight bridge over the existing Mode A reply files. It scans `done/*.reply.md`, pairs a reply with its archived
 * task file to recover the `chat-session` marker, and pushes the reply as written into that main chat. The worker's
 * transcript stays in its own session; the result text is relayed in full, never truncated or summarized.
 */
export class ChatReplyWatcher {
  private readonly seen = new Set<string>()
  /** Guards re-entrancy: a tick that runs past the next interval would otherwise race itself on the same file. */
  private running = false
  /** `root` is a function because the inbox Source may not be enabled when the plugin starts. */
  constructor(private readonly root: () => string, private readonly send: ChatReplySender) {}

  /** Returns how many new results were delivered. Safe to call on every poll tick; an overlapping tick is skipped. */
  async tick(): Promise<number> {
    if (this.running) return 0
    this.running = true
    try {
      let done: string
      try { done = join(this.root(), 'done') }
      catch { return 0 }
      if (!existsSync(done)) return 0
      let sent = 0
      const names = readdirSync(done).filter(name => name.endsWith('.reply.md')).sort()
      for (const name of names) {
        if (this.seen.has(name)) continue
        let reply: string
        try { reply = readFileSync(join(done, name), 'utf8') }
        catch { continue }
        const original = join(done, name.replace(/\.reply\.md$/, '.md'))
        let sessionId: string | undefined
        try { if (existsSync(original)) sessionId = chatSessionFrom(readFileSync(original, 'utf8')) }
        catch { /* The archived task may have been removed; the reply marker is the fallback. */ }
        // The reply-file fallback trusts worker output, which external content could steer; it only runs when the
        // archived task file is gone, and the reply carries the worker's result text either way.
        sessionId ??= chatSessionFrom(reply)
        if (!sessionId) { this.seen.add(name); continue }
        try {
          await this.send(sessionId, `Task result:\n${reply}`)
          this.seen.add(name)
          sent++
        } catch { /* Leave it unseen so the next tick retries the delivery. */ }
      }
      return sent
    } finally { this.running = false }
  }
}
