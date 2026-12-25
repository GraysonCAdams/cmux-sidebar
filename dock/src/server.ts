// The viewer: one process per machine, on a fixed loopback port. It owns the
// boards (store.ts), serves the pane (web/), and takes calls from the MCP
// servers and hooks of every Claude Code and Codex chat. Binding the port is
// the lock: a second viewer finds it taken and exits, leaving the first.
//
// Requests that change anything need the token in STATE_DIR/token (mode 600)
// as X-CA-Token, and every request must name this host and port in Host. A web
// page elsewhere can neither send the custom header without a preflight this
// server never answers, nor reach it through a rebound DNS name.

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { appendFileSync, createReadStream, existsSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { basename, dirname, extname, join, normalize, resolve, sep, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  addPin, addShow, decisionCount, dismissShows, endTurn, isBehind, isPaneWanted, labelOf, openNote, openShows, ordered, refNote, refOf, refsIn,
  isOnScreen, isReadable, linkOf, markSeen, relateShow, removePins, setHighlight, startStep, startTurn, summary, viewedNote,
} from './board.ts'
import { BASE_URL, CHATS_DIR, CLICKS_FILE, HOST, MEDIA_DIR, PORT, STATE_DIR, TOKEN_FILE, readConfig, readToken, writeConfig } from './config.ts'
import { agentAbove, attachedSockets, browse, closeSurface, docksShowing, dtachNameOf, endReview, focusChat, hideDock, isCmuxFront, readScreen, showDock, isAlive, isBrowserEnabled, openDock, panesAt, publishSidebar, sayToChat, selectWorkspace, tree, viewerOf, workspaceOf, workspaceTitle } from './cmux.ts'
import { cleanOptions, parseOptions } from './options.ts'
import { ACCEPTS, accepts, contentType, documentFormat, pngSize } from './media.ts'
import { Store, chatKey } from './store.ts'
import type { Agent, Chat, Config, MediaFile, PinKind, Show, ShowTool } from './types.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const WEB = join(ROOT, 'web')
const VENDOR: Record<string, string> = {
  'marked.js': join(ROOT, 'node_modules/marked/lib/marked.esm.js'),
  'purify.js': join(ROOT, 'node_modules/dompurify/dist/purify.es.mjs'),
  'mermaid.js': join(ROOT, 'node_modules/mermaid/dist/mermaid.min.js'),
}
/** See ensureViewer in client.ts. */
const HAS_CMUX_ACCESS = process.env.CMUX_SOCKET_CAPABILITY !== undefined
const VERSION = (JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string }).version

/** The pane's ack heartbeat counts as "on screen" for this long. */
const VIEW_FRESH_MS = 45_000

function ensureToken(): string {
  const had = readToken()
  if (had !== null && had.length >= 32) return had
  mkdirSync(STATE_DIR, { recursive: true })
  const t = randomBytes(24).toString('hex')
  writeFileSync(TOKEN_FILE, t, { mode: 0o600 })
  return t
}

type Identity = { agent: Agent; agentPid?: number; sessionId?: string; cwd?: string }
type ToolResult = { text: string; isError?: boolean }

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : ''
}
function strs(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
}
function arr<T>(v: unknown): T[] | undefined {
  return Array.isArray(v) && v.length > 0 ? (v as T[]) : undefined
}

export class Viewer {
  readonly store = new Store(CHATS_DIR, MEDIA_DIR)
  readonly token = ensureToken()
  config: Config = readConfig()
  private readonly clients = new Set<ServerResponse>()
  private readonly viewed = new Map<string, { id: string; at: number }>()
  private readonly published = new Map<string, string>()
  /** Shown work each chat had in the pane at its last change. */
  private readonly shownCount = new Map<string, number>()
  private readonly lastOpen = new Map<string, number>()
  private readonly lastResolve = new Map<string, number>()

  constructor() {
    this.store.load()
  }

  // ---- chats

  private keyFor(id: Identity): string {
    if (id.agent === 'claude' && id.agentPid !== undefined) {
      const bound = this.store.pidToKey.get(id.agentPid)
      if (bound !== undefined) return bound
    }
    const session = id.sessionId !== undefined && id.sessionId !== '' ? id.sessionId : `pid-${id.agentPid ?? 0}`
    return chatKey(id.agent, session)
  }

  private async chatFor(id: Identity, resolveAgain = false): Promise<Chat> {
    const key = this.keyFor(id)
    let c = this.store.get(key) ?? this.store.ensure(id.agent, key.slice(key.indexOf(':') + 1), { cwd: id.cwd ?? '' })
    const patch: Partial<Chat> = {}
    if (id.agentPid !== undefined && c.agentPid !== id.agentPid) patch.agentPid = id.agentPid
    if (id.cwd !== undefined && id.cwd !== '' && c.cwd === '') patch.cwd = id.cwd
    if (c.endedAt !== undefined && id.agentPid !== undefined && isAlive(id.agentPid)) patch.endedAt = undefined
    const pid = patch.agentPid ?? c.agentPid
    const stale = Date.now() - (this.lastResolve.get(key) ?? 0) > 60_000
    if (pid !== undefined && (c.workspaceId === undefined || resolveAgain || stale)) {
      this.lastResolve.set(key, Date.now())
      const ws = await workspaceOf(pid)
      if (ws !== null && ws !== c.workspaceId) patch.workspaceId = ws
    }
    const ws = patch.workspaceId ?? c.workspaceId
    if (ws !== undefined) {
      const title = await workspaceTitle(ws)
      if (title !== undefined && title !== c.title) patch.title = title
    }
    if (Object.keys(patch).length > 0) c = this.store.update(key, x => ({ ...x, ...patch })) ?? c
    if (c.agent === 'claude' && c.agentPid !== undefined) this.store.bindPid(c.agentPid, c.key)
    return c
  }

  // ---- after every change

  /** Tells every open pane to read the state again. */
  private announce(): void {
    for (const res of this.clients) res.write(`event: v\ndata: ${this.store.version}\n\n`)
  }

  /**
   * Takes chats whose agent process is gone out of the pane, and their count off the sidebar
   * row, unless a running chat has that row now.
   */
  private async dropEnded(): Promise<void> {
    const dead = this.store.endDead(isAlive)
    if (dead.length === 0) return
    this.announce()
    const rows = new Set(this.store.visible().map(c => c.workspaceId))
    for (const c of dead) {
      if (c.workspaceId === undefined || rows.has(c.workspaceId) || (decisionCount(c) === 0 && c.highlight === undefined)) continue
      log(`${c.key} has ended: its items leave the pane`)
      this.published.delete(c.key)
      await publishSidebar(c.workspaceId, 0, '')
    }
  }

  private async changed(key: string, opts: { shown?: boolean } = {}): Promise<string | null> {
    this.announce()
    const c = this.store.get(key)
    if (c === undefined) return null
    void this.reviewed(c)
    await this.sidebar(c)
    if (opts.shown === true || isPaneWanted(c)) return this.ensurePane(c)
    return null
  }

  /** The workspace's sidebar badge: only once this chat has pinned here, so another pin tool's badge is not overwritten with 0. */
  private async sidebar(c: Chat): Promise<void> {
    if (!c.hasPinned || c.workspaceId === undefined) return
    const now = `${decisionCount(c)}\n${c.highlight?.reason ?? ''}`
    if (this.published.get(c.key) === now) return
    this.published.set(c.key, now)
    const socket = c.agentPid === undefined ? undefined : (await dtachNameOf(c.agentPid))?.socket
    await publishSidebar(c.workspaceId, decisionCount(c), c.highlight?.reason ?? '', socket)
  }

  /**
   * Ends the review bell when a Claude chat's last shown work leaves the pane, whoever cleared it.
   * After a restart the earlier count is unknown, so a chat's first change with none left counts
   * too: the bell may date from before.
   */
  private async reviewed(c: Chat): Promise<void> {
    const before = this.shownCount.get(c.key)
    const now = openShows(c).length
    this.shownCount.set(c.key, now)
    if (now > 0 || before === 0 || c.shows.length === 0) return
    if (c.agent !== 'claude' || c.agentPid === undefined || !isAlive(c.agentPid)) return
    const chat = await dtachNameOf(c.agentPid)
    if (chat !== null) await endReview(chat.name, c)
  }

  /** The one pane page. Both modes use it: per-chat mode is a view of it scoped to the selected chat, not a tab per chat. */
  paneUrl(c?: Chat): string {
    return c === undefined || this.config.mode === 'per-chat' ? `${BASE_URL}/` : `${BASE_URL}/?tab=${encodeURIComponent(c.key)}`
  }

  /**
   * Opens the pane in the Dock if no tab there shows it. When cmux does not say, nothing opens and
   * the next change asks again. Returns a note for the agent when it could not open.
   */
  async ensurePane(c: Chat, force = false): Promise<string | null> {
    if (!force && !this.config.autoOpen) return null
    if (c.workspaceId === undefined) return 'The pane is at ' + this.paneUrl(c) + ' (this chat is not in a cmux workspace).'
    const last = this.lastOpen.get(c.key) ?? 0
    if (!force && Date.now() - last < 5000) return null
    this.lastOpen.set(c.key, Date.now())
    const open = await this.onePane()
    if (open === null || open > 0) return null
    const r = await openDock(c.workspaceId, this.paneUrl(c))
    if (r === 'browser-off') return `The cmux Dock pane could not open: cmux's embedded browser is off (cmux browser enable). The pane is at ${this.paneUrl(c)}.`
    if (r === 'failed') return `The cmux Dock pane did not open. The pane is at ${this.paneUrl(c)}.`
    return null
  }

  /**
   * Keeps one pane tab in the Dock and closes any extra: WebKit allows 6 connections to a host and
   * each tab's live updates hold one, so a few extra tabs leave the pane unable to load or send.
   * Keeps the tab on show, else the first. Returns how many were open, or null when cmux did not say.
   */
  private async onePane(): Promise<number | null> {
    const open = await panesAt(`${BASE_URL}/`)
    if (open === null) return null
    const keep = open.find(p => p.surface.selected_in_pane === true) ?? open[0]
    for (const p of open) if (p !== keep && p.surface.ref !== undefined) await closeSurface(p.surface.ref, p.window)
    if (open.length > 1) log(`closed ${open.length - 1} extra pane tab(s)`)
    return open.length
  }

  /** Runs at start and on a mode switch. The mode only changes what the one page shows. */
  async applyMode(): Promise<void> {
    if (!(await isBrowserEnabled())) return
    const open = await this.onePane()
    this.lastOpen.clear()
    if (open === 0 && this.config.autoOpen) {
      const anchor = this.store.visible().find(c => c.workspaceId !== undefined)
      if (anchor !== undefined) await this.ensurePane(anchor, true)
    }
  }

  // ---- hooks

  async hook(event: string, agent: Agent, hookPid: number, payload: Record<string, unknown>): Promise<{ context?: string }> {
    const sessionId = str(payload.session_id) || str(payload.sessionId) || str(payload.thread_id)
    if (sessionId === '') return {}
    // A tool step is the hot path: no process lookups, and nothing to do for a chat that never pinned.
    if (event === 'step' || event === 'stop') {
      const key = chatKey(agent, sessionId)
      const c = this.store.get(key)
      if (c === undefined || c.pins.length === 0) return {}
      this.store.update(key, event === 'step' ? startStep : endTurn)
      await this.changed(key)
      return {}
    }
    const above = await agentAbove(hookPid)
    const id: Identity = { agent, sessionId, cwd: str(payload.cwd), ...(above !== null ? { agentPid: above.pid } : {}) }
    if (agent === 'claude' && above !== null) this.store.bindPid(above.pid, chatKey(agent, sessionId))
    const c = await this.chatFor(id, event === 'session-start')
    if (event !== 'prompt') return {}
    const had = c.highlight !== undefined
    const next = this.store.update(c.key, startTurn) ?? c
    if (had || next.pins.length > 0) await this.changed(c.key)
    const text = str(payload.prompt)
    const seen = this.viewed.get(c.key)
    const viewedPin = refsIn(text).length === 0 && seen !== undefined && Date.now() - seen.at < VIEW_FRESH_MS
      ? next.pins.find(p => p.id === seen.id)
      : undefined
    const notes = [refNote(next, text), viewedPin === undefined ? null : viewedNote(viewedPin), openNote(next)].filter((n): n is string => n !== null)
    if (notes.length > 0) log(`prompt note for ${c.key}: ${next.pins.map(labelOf).join(', ')}${viewedPin !== undefined ? ` (viewing ${labelOf(viewedPin)})` : ''}`)
    return notes.length === 0 ? {} : { context: notes.join('\n\n') }
  }

  // ---- tools

  async tool(name: string, args: Record<string, unknown>, id: Identity): Promise<ToolResult> {
    try {
      switch (name) {
        case 'pin_item': return await this.pin(args, id)
        case 'clear_items': return await this.clear(args, id)
        case 'highlight_chat': return await this.highlight(args, id)
        case 'show_image': return await this.show('image', args, id)
        case 'show_video': return await this.show('video', args, id)
        case 'show_audio': return await this.show('audio', args, id)
        case 'show_document': return await this.show('document', args, id)
        case 'show_html': return await this.show('html', args, id)
        default: return { text: `Unknown tool ${name}.`, isError: true }
      }
    } catch (e) {
      return { text: `${name} failed: ${(e as Error).message}`, isError: true }
    }
  }

  private async pin(args: Record<string, unknown>, id: Identity): Promise<ToolResult> {
    const topic = str(args.topic)
    const body = str(args.body)
    const kind = args.kind === undefined || args.kind === 'answer' ? 'answer' : args.kind === 'decision' ? 'decision' : null
    if (topic === '' || body === '') return { text: 'pin_item needs a topic and a body.', isError: true }
    if (kind === null) return { text: "pin_item: kind is 'answer' or 'decision'.", isError: true }
    const link = linkOf(str(args.url), str(args.url_label))
    if (link === null) return { text: `pin_item: url takes a web page (http or https); ${str(args.url)} is not one.`, isError: true }
    const c = await this.chatFor(id)
    const imagePath = str(args.image)
    let image: Chat['pins'][number]['image']
    if (imagePath !== '') {
      if (!isAbsolute(imagePath) || !existsSync(imagePath) || !accepts('image', imagePath)) {
        return { text: `pin_item: ${imagePath} is not a readable image (give an absolute path to a PNG).`, isError: true }
      }
      const file = this.store.keep(c.key, imagePath, `pin-${c.dseq + c.aseq + 1}`)
      image = { path: imagePath, file, ...(pngSize(imagePath) ?? {}) }
    }
    const reason = str(args.highlight)
    const options = kind === 'decision' ? cleanOptions(args.options) : null
    const next = this.store.update(c.key, x => {
      const pinned = addPin(x, { kind: kind as PinKind, topic, question: str(args.question), body, ...(image !== undefined ? { image } : {}), ...(options !== null ? { options } : {}), ...(link !== undefined ? { link } : {}) }, strs(args.supersedes))
      return reason === '' ? pinned : setHighlight(pinned, reason, { pin: pinned.pins.at(-1)?.id })
    }) ?? c
    const added = next.pins.at(-1)
    if (image !== undefined) this.dropShownCopies(c, image.file)
    await this.changed(c.key)
    return { text: `Pinned as ${added === undefined ? '?' : labelOf(added)}. ${summary(this.store.get(c.key) ?? next)}` }
  }

  /**
   * A picture pinned in an answer or decision leaves Shown: any open shown card in this chat or
   * its workspace whose image (or its before image) is the same bytes is dismissed, so the
   * picture is listed once, on the pin.
   */
  private dropShownCopies(c: Chat, file: string): void {
    const digest = (key: string, f?: string): string | null => {
      const p = f === undefined ? null : this.store.mediaPath(key, f)
      try { return p === null ? null : createHash('sha1').update(readFileSync(p)).digest('hex') } catch { return null }
    }
    const hash = digest(c.key, file)
    if (hash === null) return
    for (const o of this.store.visible()) {
      if (o.key !== c.key && (c.workspaceId === undefined || o.workspaceId !== c.workspaceId)) continue
      const refs = o.shows.filter(s => s.dismissed !== true && (digest(o.key, s.media.file) === hash || digest(o.key, s.compare?.file) === hash)).map(s => `#${s.n}`)
      if (refs.length === 0) continue
      log(`pinned image already shown in ${o.key}: dropping ${refs.join(', ')}`)
      if (this.store.update(o.key, x => dismissShows(x, refs)) !== undefined && o.key !== c.key) void this.changed(o.key)
    }
  }

  private async clear(args: Record<string, unknown>, id: Identity): Promise<ToolResult> {
    const c = await this.chatFor(id)
    const ids = strs(args.ids)
    const next = this.store.update(c.key, x => dismissShows(removePins(x, ids), ids)) ?? c
    await this.changed(c.key)
    return { text: `Cleared. ${summary(next)}` }
  }

  private async highlight(args: Record<string, unknown>, id: Identity): Promise<ToolResult> {
    const link = linkOf(str(args.url), str(args.url_label))
    if (link === null) return { text: `highlight_chat: url takes a web page (http or https); ${str(args.url)} is not one.`, isError: true }
    const c = await this.chatFor(id)
    const reason = str(args.reason)
    const body = str(args.body)
    this.store.update(c.key, x => ({ ...setHighlight(x, reason, { ...(body !== '' ? { body } : {}), ...(link !== undefined ? { link } : {}) }), hasPinned: true }))
    await this.changed(c.key)
    if (reason === '') return { text: 'Highlight removed.' }
    return { text: `Highlighted until the user's next message here.${body === '' ? ' Its card in the pane has no text yet: call highlight_chat again with `body` (what happened and what they should do) and, when it is about a page, `url`.' : ''}` }
  }

  private async show(tool: ShowTool, args: Record<string, unknown>, id: Identity): Promise<ToolResult> {
    const path = str(args.path)
    const fn = `show_${tool}`
    const check = (p: string): string | null => {
      if (!isAbsolute(p)) return `${fn}: give an absolute path (${p}).`
      if (!existsSync(p) || !statSync(p).isFile()) return `${fn}: ${p} does not exist.`
      if (!accepts(tool, p)) return `${fn} takes ${ACCEPTS[tool]}; ${basename(p)} is not one.`
      return null
    }
    const bad = check(path)
    if (bad !== null) return { text: bad, isError: true }
    const comparePath = str(args.compare)
    if (comparePath !== '') {
      const badCompare = check(comparePath)
      if (badCompare !== null) return { text: badCompare, isError: true }
    }
    const c = await this.chatFor(id)
    const n = c.sseq + 1
    const keep = (p: string, tag: string): MediaFile => (tool === 'html' ? { path: p } : { path: p, file: this.store.keep(c.key, p, tag) })
    const versions = arr<{ path?: unknown; note?: unknown }>(args.versions)
      ?.filter(v => typeof v.path === 'string' && check(v.path) === null)
      .map((v, i) => ({ ...keep(v.path as string, `${n}-v${i + 1}`), ...(typeof v.note === 'string' ? { note: v.note } : {}) }))
    const show: Omit<Show, 'n' | 'id' | 'thread' | 'at'> = {
      tool,
      title: str(args.title) || basename(path),
      media: keep(path, `${n}`),
      ...(tool === 'document' ? { format: documentFormat(path) } : {}),
      ...(comparePath !== '' ? { compare: keep(comparePath, `${n}-before`) } : {}),
      ...(str(args.label) !== '' ? { label: str(args.label) } : {}),
      ...(str(args.compare_label) !== '' ? { compareLabel: str(args.compare_label) } : {}),
      ...(arr(args.changes) !== undefined ? { changes: arr(args.changes) } : {}),
      ...(str(args.changes_title) !== '' ? { changesTitle: str(args.changes_title) } : {}),
      ...(arr(args.checks) !== undefined ? { checks: arr(args.checks) } : {}),
      ...(arr(args.compare_checks) !== undefined ? { compareChecks: arr(args.compare_checks) } : {}),
      ...(arr(args.summary) !== undefined ? { summary: arr<Show['summary'] & object>(args.summary)?.slice(0, 3) } : {}),
      ...(versions !== undefined && versions.length > 0 ? { versions } : {}),
      ...(str(args.url) !== '' ? { url: str(args.url) } : {}),
      ...(str(args.pr) !== '' ? { pr: str(args.pr) } : {}),
    } as Omit<Show, 'n' | 'id' | 'thread' | 'at'>
    let previous = str(args.previous)
    // Work shown again from another chat in this workspace (a Claude tag-in)
    // or without `previous`: the same bytes stay quiet, a revision replaces
    // the card it revises (see relateShow).
    const digest = (key: string, f?: string): string | null => {
      const p = f === undefined ? null : this.store.mediaPath(key, f)
      try { return p === null ? null : createHash('sha1').update(readFileSync(p)).digest('hex') } catch { return null }
    }
    const rel = relateShow(this.store.visible(), c.key, c.workspaceId, show, digest(c.key, show.media.file), (o, s) => digest(o.key, s.media.file))
    const own = rel.revises.find(r => r.chat === c.key)
    if (previous === '' && own !== undefined) previous = `#${own.n}`
    for (const r of rel.revises.filter(r => r.chat !== c.key)) {
      if (this.store.update(r.chat, x => dismissShows(x, [`#${r.n}`])) !== undefined) void this.changed(r.chat)
    }
    let added: Show | undefined
    this.store.update(c.key, x => {
      const r = addShow(x, rel.repeat ? { ...show, dismissed: true } : show, previous === '' ? undefined : previous)
      added = r.show
      return r.chat
    })
    const note = await this.changed(c.key, { shown: true })
    const where = `the Dock pane, tab "${c.title ?? basename(c.cwd) ?? c.agent}"`
    const lead = rel.repeat
      ? `Not shown again: the same file is already in the Needs attention pane for this workspace (recorded as ${added?.id ?? '#?'}).`
      : `Shown as ${added?.id ?? '#?'} in the Needs attention pane (${where}).${rel.revises.length > 0 ? ' It replaces the earlier card of the same work.' : ''} The user sees it; you do not. Clear it with clear_items once it is approved, shipped or replaced.`
    return { text: [lead, note].filter(Boolean).join(' ') }
  }

  // ---- the pane's own calls

  ack(key: string, ids: string[]): void {
    if (this.store.update(key, x => removePins(x, ids)) !== undefined) void this.changed(key)
  }

  /**
   * Sends "<ref> <text>" into the chat that made the pin, as the person's own
   * message: a tapped option ("`4 a") or the card's free-text field. Only for
   * a pin still open in a chat whose agent still runs. A delivered reply
   * removes the pin (the pane took the card off at the tap); a refused one
   * leaves it, and the pane puts the card back.
   */
  async say(key: string, pinId: string, text: string, trace?: unknown): Promise<{ ok: boolean; sent?: string; reason?: string }> {
    const c = this.store.get(key)
    const p = c?.pins.find(x => x.id === pinId)
    if (c === undefined || p === undefined) return { ok: false, reason: 'that item is no longer open' }
    const said = text.replace(/[\x00-\x1f\x7f]+/g, ' ').trim()
    if (said === '' || said.length > 2000) return { ok: false, reason: 'nothing to send' }
    if (c.endedAt !== undefined || c.agentPid === undefined || !isAlive(c.agentPid)) return { ok: false, reason: 'the chat has ended' }
    const message = `${refOf(p)} ${said}`
    const r = await sayToChat(c.agentPid, message)
    // The question goes in too: once answered the pin is gone, and "`4 a" alone says nothing.
    log(`say to ${c.key}: ${message} (${p.topic}: ${p.question}) -> ${r.ok ? r.via : r.reason}`)
    if (trace !== undefined) noteClick({ at: new Date().toISOString(), chat: c.key, topic: p.topic, sent: message, trace })
    if (!r.ok) return { ok: false, reason: r.reason }
    this.ack(key, [pinId])
    return { ok: true, sent: message }
  }

  /**
   * "Reply as": brings the pin's chat to the front and types "<ref> " into its composer without
   * sending, for the person to finish. The pin stays open: nothing has been answered yet.
   */
  async draft(key: string, pinId: string): Promise<{ ok: boolean; reason?: string }> {
    const c = this.store.get(key)
    const p = c?.pins.find(x => x.id === pinId)
    if (c === undefined || p === undefined) return { ok: false, reason: 'that item is no longer open' }
    if (c.endedAt !== undefined || c.agentPid === undefined || !isAlive(c.agentPid)) return { ok: false, reason: 'the chat has ended' }
    const focused = await focusChat(c.agentPid, c.workspaceId)
    const r = await sayToChat(c.agentPid, `${refOf(p)} `, false)
    log(`draft in ${c.key}: ${refOf(p)} -> ${r.ok ? r.via : r.reason}${focused ? '' : ' (tab not focused)'}`)
    return r.ok ? { ok: true } : { ok: false, reason: r.reason }
  }

  view(key: string, id: string | null): void {
    if (id === null) this.viewed.delete(key)
    else this.viewed.set(key, { id, at: Date.now() })
  }

  state(only?: string) {
    const chats = this.store.visible(Date.now(), only === '' ? undefined : only).map(c => ({
      key: c.key,
      agent: c.agent,
      title: c.title ?? (basename(c.cwd) || c.agent),
      cwd: c.cwd,
      ended: c.endedAt !== undefined || (c.agentPid !== undefined && !isAlive(c.agentPid)),
      isIdle: c.isIdle,
      highlight: c.highlight ?? null,
      wanted: isPaneWanted(c),
      updatedAt: c.updatedAt,
      pins: ordered(c).filter(p => p.seenAt === undefined).map(p => ({
        ...p, shown: labelOf(p), ref: refOf(p), behind: isBehind(c, p),
        ...(p.kind === 'decision' ? { options: p.options ?? parseOptions(p.body) } : {}),
      })),
      shows: undismissed(c.shows),
    }))
    return { version: this.store.version, config: this.config, chats }
  }

  // ---- HTTP

  listen(): Promise<void> {
    const server = createServer((req, res) => {
      this.route(req, res).catch(e => {
        if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain' })
        res.end(String((e as Error).message))
      })
    })
    setInterval(() => {
      for (const res of this.clients) res.write(': keepalive\n\n')
    }, 25_000).unref()
    setInterval(() => { void this.followFocus() }, 1000).unref()
    setInterval(() => { void this.dropEnded() }, 2000).unref()
    return new Promise((ok, fail) => {
      server.once('error', fail)
      server.listen(PORT, HOST, () => ok())
    })
  }

  private async route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.headers.host !== `${HOST}:${PORT}` && req.headers.host !== `localhost:${PORT}`) {
      res.writeHead(421).end()
      return
    }
    const url = new URL(req.url ?? '/', BASE_URL)
    const p = url.pathname
    if (req.method === 'GET') {
      if (p === '/' || p === '/index.html') return this.index(res)
      if (p === '/api/health') return json(res, { ok: true, pid: process.pid, version: VERSION, hasCmuxAccess: HAS_CMUX_ACCESS })
      if (p === '/api/state') return json(res, this.state(url.searchParams.get('chat') ?? undefined))
      if (p === '/api/events') return this.events(req, res)
      if (p.startsWith('/static/')) return sendFile(req, res, safeJoin(WEB, p.slice('/static/'.length)))
      if (p.startsWith('/vendor/')) return sendFile(req, res, VENDOR[p.slice('/vendor/'.length)] ?? null)
      if (p.startsWith('/media/')) return this.media(req, res, p)
      if (p.startsWith('/raw/')) return this.raw(req, res, p)
      res.writeHead(404).end()
      return
    }
    if (req.method !== 'POST' || req.headers['x-ca-token'] !== this.token) {
      res.writeHead(403).end()
      return
    }
    const body = (await readJson(req)) as Record<string, unknown>
    if (p === '/api/tool') {
      const ident = body.identity as Identity
      return json(res, await this.tool(str(body.name), (body.args ?? {}) as Record<string, unknown>, ident))
    }
    if (p === '/api/hook') return json(res, await this.hook(str(body.event), (str(body.agent) || 'unknown') as Agent, Number(body.hookPid ?? 0), (body.payload ?? {}) as Record<string, unknown>))
    if (p === '/api/ack') {
      this.ack(str(body.chat), strs(body.ids))
      return json(res, { ok: true })
    }
    if (p === '/api/unhighlight') {
      const key = str(body.chat)
      if (this.store.update(key, x => setHighlight(x, '')) !== undefined) void this.changed(key)
      return json(res, { ok: true })
    }
    if (p === '/api/dismiss') {
      // [{chat, thread}]: clear shown work from the pane; the kept files stay on disk.
      const items = Array.isArray(body.items) ? (body.items as { chat?: unknown; thread?: unknown }[]) : []
      const byChat = new Map<string, Set<number>>()
      for (const it of items) if (typeof it.chat === 'string' && typeof it.thread === 'number') {
        byChat.set(it.chat, (byChat.get(it.chat) ?? new Set()).add(it.thread))
      }
      for (const [key, threads] of byChat) {
        if (this.store.update(key, x => ({ ...x, shows: x.shows.map(s => threads.has(s.thread) ? { ...s, dismissed: true } : s) })) !== undefined) void this.changed(key)
      }
      return json(res, { ok: true })
    }
    if (p === '/api/say') return json(res, await this.say(str(body.chat), str(body.pin), str(body.text), body.trace))
    if (p === '/api/draft') return json(res, await this.draft(str(body.chat), str(body.pin)))
    if (p === '/api/view') {
      this.view(str(body.chat), typeof body.id === 'string' ? body.id : null)
      return json(res, { ok: true })
    }
    if (p === '/api/config') {
      const before = this.config.mode
      this.config = writeConfig({
        ...(body.mode === 'shared' || body.mode === 'per-chat' ? { mode: body.mode } : {}),
        ...(typeof body.autoOpen === 'boolean' ? { autoOpen: body.autoOpen } : {}),
      })
      for (const r of this.clients) r.write(`event: v\ndata: ${this.store.version}\n\n`)
      if (before !== this.config.mode) { this.viewCount = -1; await this.applyMode() } // a mode switch is not a clear
      return json(res, this.config)
    }
    if (p === '/api/quicklook') {
      // Only a kept copy can be previewed: mediaPath refuses any name that is not a bare file name.
      const file = this.store.mediaPath(str(body.chat), str(body.file))
      if (file === null || process.platform !== 'darwin') return json(res, { ok: false })
      return json(res, { ok: quickLook(file) })
    }
    if (p === '/api/browse') return json(res, { ok: await browse(str(body.url)) })
    if (p === '/api/go') {
      // A card's chat chip: switch cmux to that chat's tab (its workspace when no tab shows it).
      const c = this.store.get(str(body.chat))
      if (c === undefined) return json(res, { ok: false })
      if (c.agentPid !== undefined && isAlive(c.agentPid)) return json(res, { ok: await focusChat(c.agentPid, c.workspaceId) })
      return json(res, { ok: c.workspaceId !== undefined && await selectWorkspace(c.workspaceId) })
    }
    if (p === '/api/open') {
      const key = str(body.chat)
      const c = key === '' ? this.store.visible().find(x => x.workspaceId !== undefined) : this.store.get(key)
      if (c === undefined) return json(res, { note: `Nothing to open yet. The pane is at ${this.paneUrl()}.` })
      const ws = str(body.workspace)
      return json(res, { note: (await this.ensurePane(ws === '' ? c : { ...c, workspaceId: ws }, true)) ?? 'open' })
    }
    res.writeHead(404).end()
  }

  private index(res: ServerResponse): void {
    // __BUILD__ changes whenever the pane's code does, so a page that cached the old script under
    // the long max-age it once had still loads the new one.
    const build = ['app.js', 'app.css'].map(f => statSync(join(WEB, f)).mtimeMs).join('-')
    const html = readFileSync(join(WEB, 'index.html'), 'utf8').replace('__TOKEN__', this.token).replaceAll('__BUILD__', build)
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
    res.end(html)
  }

  /**
   * Tells open panes which chat's workspace is selected in cmux, so a pane
   * filtered to one chat's tab follows the user to the chat they switch to.
   * Polls every second, with or without a pane connected.
   */
  private focusKey: string | null = null
  private async followFocus(): Promise<void> {
    // Runs with no pane connected too: a hidden Dock may have dropped its page, and reopening
    // the Dock is this loop's job.
    const ws = (await tree(900))?.active?.workspace_id
    if (ws === undefined) return
    const key = (await this.chatOnWorkspace(ws))?.key ?? null
    if (key !== this.focusKey) {
      this.focusKey = key
      for (const res of this.clients) res.write(`event: focus\ndata: ${key ?? ''}\n\n`)
    }
    await this.watchSeen()
    await this.closeWhenEmpty()
  }

  private seenAt = 0

  /**
   * Marks answers the person has read in the chat itself, so the pane does not list them: while
   * cmux is in front, the selected tab is a chat with unread answers, and the tab's visible
   * screen (wherever it is scrolled to) holds the chat's own wording of one (see isOnScreen).
   * An item that marks the chat orange in the sidebar is left alone (see isReadable).
   * Every 2 s, and only reads a screen when such a chat is the one in view.
   */
  private async watchSeen(): Promise<void> {
    if (Date.now() - this.seenAt < 2000) return
    this.seenAt = Date.now()
    const unread = this.store.visible().filter(c => c.agentPid !== undefined && isAlive(c.agentPid) && c.pins.some(p => isReadable(c, p)))
    if (unread.length === 0) return
    const surface = (await tree(900))?.active?.surface_id
    if (surface === undefined || !(await isCmuxFront())) return
    for (const c of unread) {
      if ((await viewerOf(c.agentPid as number, c.workspaceId))?.surface !== surface) continue
      const screen = await readScreen(surface)
      const ids = c.pins.filter(p => isReadable(c, p) && isOnScreen(p.body, screen)).map(p => p.id)
      if (ids.length === 0) return
      log(`read in chat ${c.key}: ${ids.join(', ')}`)
      if (this.store.update(c.key, x => markSeen(x, ids)) !== undefined) void this.changed(c.key)
      return
    }
  }

  /**
   * The chat a workspace shows: the one its record names, else the one whose dtach socket a
   * terminal there is attached to (a second workspace showing the same chat, such as a sidebar
   * group's row beside its header).
   */
  private socketOf = new Map<number, string | null>()
  private async chatOnWorkspace(ws: string): Promise<Chat | undefined> {
    const chats = this.store.visible().sort((a, b) => b.updatedAt - a.updatedAt)
    const named = chats.find(c => c.workspaceId === ws)
    if (named !== undefined) return named
    const socks = await attachedSockets(ws)
    if (socks.length === 0) return undefined
    for (const c of chats) {
      if (c.agentPid === undefined) continue
      if (!this.socketOf.has(c.agentPid)) this.socketOf.set(c.agentPid, (await dtachNameOf(c.agentPid))?.socket ?? null)
      const sock = this.socketOf.get(c.agentPid)
      if (sock != null && socks.includes(sock)) return c
    }
    return undefined
  }

  /**
   * Opens and closes the Dock with the view (every chat when shared, the selected chat in
   * per-chat mode). It closes once the view goes from some open pins or shown work to none while
   * the Dock is open on the pane's tab, and opens again when you move to a chat with items or an
   * item arrives in an empty view. Only on those changes, so a Dock you open or close by hand
   * stays that way until the next one.
   */
  private viewCount = -1
  private viewFocus: string | null = null
  private async closeWhenEmpty(): Promise<void> {
    // A workspace showing no known chat is not an empty view: leave the Dock alone.
    if (this.config.mode === 'per-chat' && this.focusKey === null) { this.viewCount = -1; return }
    const chats = this.config.mode === 'per-chat'
      ? this.store.visible().filter(c => c.key === this.focusKey)
      : this.store.visible()
    const n = chats.reduce((sum, c) => sum + c.pins.length + undismissed(c.shows).length + (c.highlight !== undefined ? 1 : 0), 0)
    const was = this.viewCount
    const moved = this.viewFocus !== this.focusKey
    this.viewCount = n
    this.viewFocus = this.focusKey
    if (was > 0 && n === 0) {
      for (const w of await docksShowing(`${BASE_URL}/`)) await hideDock(w)
    } else if (n > 0 && (was === 0 || moved)) {
      const win = (await tree(900))?.active?.window_ref
      if (win !== undefined) await showDock(win)
    }
  }

  private events(req: IncomingMessage, res: ServerResponse): void {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' })
    res.write(`event: v\ndata: ${this.store.version}\n\n`)
    res.write(`event: focus\ndata: ${this.focusKey ?? ''}\n\n`)
    this.clients.add(res)
    req.on('close', () => this.clients.delete(res))
  }

  /** /media/<chat>/<file>: a kept copy. */
  private media(req: IncomingMessage, res: ServerResponse, p: string): void {
    const [, , key, file] = p.split('/')
    sendFile(req, res, key === undefined || file === undefined ? null : this.store.mediaPath(decodeURIComponent(key), decodeURIComponent(file)))
  }

  /** /raw/<chat>/<n>/<path>: an HTML page shown with show_html, and the files beside it, from its own folder. */
  private raw(req: IncomingMessage, res: ServerResponse, p: string): void {
    const [, , key, n, ...rest] = p.split('/')
    const c = key === undefined ? undefined : this.store.get(decodeURIComponent(key))
    const s = c?.shows.find(x => String(x.n) === n && x.tool === 'html')
    if (s === undefined) {
      res.writeHead(404).end()
      return
    }
    const which = url(req).searchParams.get('side') === 'before' && s.compare !== undefined ? s.compare : s.media
    sendFile(req, res, safeJoin(dirname(which.path), rest.map(decodeURIComponent).join('/')))
  }
}

/** Keeps how an answer was clicked, on this machine only. A note that cannot be written never stops the answer. */
function noteClick(entry: Record<string, unknown>): void {
  try { appendFileSync(CLICKS_FILE, `${JSON.stringify(entry)}\n`) } catch { /* only a note */ }
}

function log(line: string): void {
  process.stderr.write(`${new Date().toISOString()} ${line}\n`)
}

function url(req: IncomingMessage): URL {
  return new URL(req.url ?? '/', BASE_URL)
}

function json(res: ServerResponse, value: unknown): void {
  res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(value))
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > 4 * 1024 * 1024) throw new Error('request too large')
    chunks.push(chunk as Buffer)
  }
  return chunks.length === 0 ? {} : JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

/** `rel` inside `root`, or null when it would leave it. */
/**
 * Opens macOS Quick Look on a file, in front, through native/quicklook.swift
 * (`qlmanage -p` started from this background process shows no panel). The
 * helper is compiled into the state folder on first use. One preview at a
 * time: a click on another image replaces the open preview. Returns false
 * when the helper cannot be built, so the pane zooms the image itself.
 */
const QUICKLOOK_SRC = fileURLToPath(new URL('../native/quicklook.swift', import.meta.url))
const QUICKLOOK_BIN = join(STATE_DIR, 'bin', 'quicklook')
let quickLookChild: ChildProcess | undefined
function quickLook(file: string): boolean {
  if (!existsSync(QUICKLOOK_BIN) || statSync(QUICKLOOK_BIN).mtimeMs < statSync(QUICKLOOK_SRC).mtimeMs) {
    mkdirSync(dirname(QUICKLOOK_BIN), { recursive: true })
    const built = spawnSync('/usr/bin/swiftc', ['-O', QUICKLOOK_SRC, '-o', QUICKLOOK_BIN], { stdio: 'ignore', timeout: 120_000 })
    if (built.status !== 0) return false
  }
  quickLookChild?.kill()
  const child = spawn(QUICKLOOK_BIN, [file], { stdio: 'ignore' })
  child.on('error', () => {})
  child.on('exit', () => { if (quickLookChild === child) quickLookChild = undefined })
  quickLookChild = child
  return true
}

/** A chat's shows without the work the person cleared: a thread drops out while its newest version is dismissed. */
function undismissed(shows: Show[]): Show[] {
  const newest = new Map<number, Show>()
  for (const s of shows) newest.set(s.thread, s)
  return shows.filter(s => newest.get(s.thread)?.dismissed !== true)
}

/** The pane's own code and pages: revalidated every load, so a viewer update reaches an open pane on reload. */
const CODE_EXTS = new Set(['.html', '.js', '.mjs', '.css'])

function safeJoin(root: string, rel: string): string | null {
  const full = normalize(join(root, rel))
  return full === root || full.startsWith(root.endsWith(sep) ? root : root + sep) ? full : null
}

/** Sends a file with byte ranges, which video and audio seeking need. */
function sendFile(req: IncomingMessage, res: ServerResponse, path: string | null): void {
  if (path === null || !existsSync(path) || !statSync(path).isFile()) {
    res.writeHead(404).end()
    return
  }
  const size = statSync(path).size
  const type = contentType(path)
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '')
  const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': CODE_EXTS.has(extname(path)) ? 'no-cache' : 'max-age=3600' }
  if (range === null) {
    res.writeHead(200, { ...headers, 'content-length': size })
    createReadStream(path).pipe(res)
    return
  }
  let start = range[1] === '' ? size - Number(range[2]) : Number(range[1])
  let end = range[1] !== '' && range[2] !== '' ? Number(range[2]) : size - 1
  start = Math.max(0, start)
  end = Math.min(size - 1, end)
  if (start > end) {
    res.writeHead(416, { 'content-range': `bytes */${size}` }).end()
    return
  }
  res.writeHead(206, { ...headers, 'content-length': end - start + 1, 'content-range': `bytes ${start}-${end}/${size}` })
  createReadStream(path, { start, end }).pipe(res)
}

/** Runs the viewer in this process; exits quietly when another already holds the port. */
export async function serve(): Promise<void> {
  const v = new Viewer()
  try {
    await v.listen()
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EADDRINUSE') {
      process.stderr.write(`cmux-attention: a viewer already runs on ${BASE_URL}\n`)
      process.exit(0)
    }
    throw e
  }
  void v.applyMode().catch(() => {})
  writeFileSync(join(STATE_DIR, 'viewer.pid'), String(process.pid))
  process.stderr.write(`cmux-attention ${VERSION}: viewer on ${BASE_URL} (state ${STATE_DIR}, mode ${v.config.mode})\n`)
}
