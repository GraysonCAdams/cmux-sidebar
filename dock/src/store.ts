// The viewer's state: every chat's board on disk, one JSON file per chat, so
// pins and shown work survive a restart of the viewer, the agent or the Mac.
// Only the viewer process writes here; MCP servers and hooks go through its
// HTTP API, so there is one writer and no file locking.

import { copyFileSync, constants, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename, extname, join } from 'node:path'
import { emptyChat } from './board.ts'
import { writeAtomic } from './config.ts'
import type { Agent, Chat } from './types.ts'

/** A chat with nothing open and no activity for this long drops out of the tabs. */
export const IDLE_HIDE_MS = 24 * 60 * 60 * 1000
/** Kept media and boards older than this, with nothing open, are deleted at start. */
export const PRUNE_MS = 14 * 24 * 60 * 60 * 1000

export function chatKey(agent: Agent, sessionId: string): string {
  return `${agent}:${sessionId}`
}

function fileOf(key: string): string {
  return key.replace(/[^A-Za-z0-9_.-]/g, '_') + '.json'
}

export function mediaDirOf(mediaRoot: string, key: string): string {
  return join(mediaRoot, createHash('sha256').update(key).digest('hex').slice(0, 16))
}

export class Store {
  readonly chats = new Map<string, Chat>()
  /** Claude agent pid to its current chat: a /clear keeps the process and the MCP server but starts a new session. */
  readonly pidToKey = new Map<number, string>()
  version = 0
  private readonly chatsDir: string
  private readonly mediaDir: string

  constructor(chatsDir: string, mediaDir: string) {
    this.chatsDir = chatsDir
    this.mediaDir = mediaDir
    mkdirSync(chatsDir, { recursive: true })
    mkdirSync(mediaDir, { recursive: true })
  }

  load(now = Date.now()): void {
    for (const name of readdirSync(this.chatsDir)) {
      if (!name.endsWith('.json')) continue
      try {
        const c = JSON.parse(readFileSync(join(this.chatsDir, name), 'utf8')) as Chat
        // 2.0.0 stored a highlight as its reason alone.
        if (typeof c.highlight === 'string') c.highlight = { reason: c.highlight, at: c.updatedAt }
        if (c.pins.length === 0 && now - c.updatedAt > PRUNE_MS) {
          rmSync(join(this.chatsDir, name), { force: true })
          rmSync(mediaDirOf(this.mediaDir, c.key), { recursive: true, force: true })
          continue
        }
        this.chats.set(c.key, c)
        if (c.agentPid !== undefined && c.endedAt === undefined) this.pidToKey.set(c.agentPid, c.key)
      } catch {
        // A torn or foreign file: skip it rather than refuse to start.
      }
    }
  }

  get(key: string): Chat | undefined {
    return this.chats.get(key)
  }

  /** The chat for this agent and session, made on first sight. */
  ensure(agent: Agent, sessionId: string, fields: Partial<Chat> = {}): Chat {
    const key = chatKey(agent, sessionId)
    const had = this.chats.get(key)
    if (had !== undefined) return had
    const c = emptyChat(key, { agent, sessionId, ...fields })
    this.put(c)
    return c
  }

  put(c: Chat): void {
    this.chats.set(c.key, c)
    writeAtomic(join(this.chatsDir, fileOf(c.key)), JSON.stringify(c))
    this.version += 1
  }

  update(key: string, fn: (c: Chat) => Chat): Chat | undefined {
    const c = this.chats.get(key)
    if (c === undefined) return undefined
    const next = fn(c)
    this.put(next)
    return next
  }

  /** Records that this Claude process now runs `key`; the chat it ran before has ended. */
  bindPid(pid: number, key: string): void {
    const before = this.pidToKey.get(pid)
    if (before !== undefined && before !== key) this.update(before, c => ({ ...c, endedAt: Date.now() }))
    this.pidToKey.set(pid, key)
  }

  /** Marks every chat whose agent process is gone as ended, and returns those chats. */
  endDead(isAlive: (pid: number) => boolean, now = Date.now()): Chat[] {
    const dead = [...this.chats.values()].filter(c => c.endedAt === undefined && c.agentPid !== undefined && !isAlive(c.agentPid))
    for (const c of dead) this.update(c.key, x => ({ ...x, endedAt: now }))
    return dead
  }

  /** Keeps a copy of a file the agent showed (an APFS clone where it can), so a later rm in /tmp loses nothing. */
  keep(key: string, path: string, tag: string): string {
    const dir = mediaDirOf(this.mediaDir, key)
    mkdirSync(dir, { recursive: true })
    const name = `${tag}${extname(path).toLowerCase()}`
    copyFileSync(path, join(dir, name), constants.COPYFILE_FICLONE)
    return name
  }

  mediaPath(key: string, file: string): string | null {
    if (file !== basename(file)) return null
    const p = join(mediaDirOf(this.mediaDir, key), file)
    return existsSync(p) && statSync(p).isFile() ? p : null
  }

  /**
   * The chats a pane lists. Shared mode lists every running chat with an open item, a
   * highlight, or something shown in the last day; a chat that never used the pane gets no
   * tab. Per-chat mode lists one. Most recent first. A chat that has ended is not listed: it
   * cannot take an answer. Its record stays, so a resumed chat brings its cards back.
   */
  visible(now = Date.now(), only?: string): Chat[] {
    const all = [...this.chats.values()].filter(c => c.endedAt === undefined)
    const picked = only !== undefined
      ? all.filter(c => c.key === only)
      : all.filter(c => c.pins.length > 0 || c.highlight !== undefined || (c.shows.length > 0 && now - c.updatedAt < IDLE_HIDE_MS))
    return picked.sort((a, b) => b.updatedAt - a.updatedAt)
  }
}
