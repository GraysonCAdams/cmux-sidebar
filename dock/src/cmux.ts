// Everything that talks to cmux or reads other processes: which workspace a
// chat runs in, its title, the sidebar decision badge, opening the pane in the
// Dock, typing a tapped option into a chat, and bringing a chat's tab forward with a reply
// started in it ("Reply as"), and reading a tab's screen to see what the person has read. All of it is best effort: outside cmux, or with cmux not running,
// each call does nothing and the pane still works in any browser.

import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)

const CMUX = [process.env.CMUX_ATTENTION_CMUX_BIN, '/opt/homebrew/bin/cmux', '/Applications/cmux.app/Contents/Resources/bin/cmux']
  .find((p): p is string => p !== undefined && p !== '' && existsSync(p))

async function sh(cmd: string, args: string[], env: NodeJS.ProcessEnv = {}): Promise<string> {
  try {
    const { stdout } = await run(cmd, args, { timeout: 8000, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, CMUX_QUIET: '1', ...env } })
    return stdout
  } catch {
    return ''
  }
}

export async function cmux(args: string[]): Promise<string> {
  return CMUX === undefined ? '' : sh(CMUX, args)
}

interface Proc { pid: number; ppid: number; tty: string; command: string }

async function procOf(pid: number): Promise<Proc | null> {
  const out = (await sh('/bin/ps', ['-o', 'pid=,ppid=,tty=,command=', '-p', String(pid)])).trim()
  const m = /^(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(out)
  return m === null ? null : { pid: Number(m[1]), ppid: Number(m[2]), tty: m[3] ?? '', command: m[4] ?? '' }
}

export function isAgentCommand(command: string): 'claude' | 'codex' | null {
  const argv0 = command.split(/\s+/)[0] ?? ''
  const name = argv0.slice(argv0.lastIndexOf('/') + 1)
  if (name === 'claude') return 'claude'
  if (name === 'codex') return 'codex'
  return null
}

/** The nearest claude or codex process at or above `pid`: the agent a hook runs for. */
export async function agentAbove(pid: number): Promise<{ pid: number; agent: 'claude' | 'codex' } | null> {
  let p = pid
  for (let i = 0; i < 12 && p > 1; i += 1) {
    const proc = await procOf(p)
    if (proc === null) return null
    const agent = isAgentCommand(proc.command)
    if (agent !== null) return { pid: proc.pid, agent }
    p = proc.ppid
  }
  return null
}

export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** One variable from another process's environment, as `ps -E` prints it. */
export async function envOf(pid: number, name: string): Promise<string | null> {
  const out = await sh('/bin/ps', ['-Eww', '-o', 'command=', '-p', String(pid)])
  const m = new RegExp(`(?:^|\\s)${name}=(\\S+)`).exec(out)
  return m?.[1] ?? null
}

interface TreeSurface { id: string; ref?: string; type?: string; url?: string | null; tty?: string | null; title?: string; selected_in_pane?: boolean }
interface TreeWorkspace { id: string; ref?: string; title?: string; panes?: { surfaces?: TreeSurface[] }[]; [k: string]: unknown }
interface Tree { windows: { id: string; workspaces: TreeWorkspace[]; [k: string]: unknown }[]; active?: { workspace_id?: string; surface_id?: string; window_ref?: string } }

let treeCache: { at: number; tree: Tree | null } = { at: 0, tree: null }

export async function tree(maxAgeMs = 3000): Promise<Tree | null> {
  if (Date.now() - treeCache.at < maxAgeMs) return treeCache.tree
  const out = await cmux(['tree', '--all', '--json', '--id-format', 'both'])
  let t: Tree | null = null
  try {
    t = JSON.parse(out) as Tree
  } catch {
    t = null
  }
  treeCache = { at: Date.now(), tree: t }
  return t
}

/** Every surface cmux lists anywhere in the tree, Dock surfaces included, with its workspace. */
export function surfacesOf(t: Tree): { workspace: string | null; surface: TreeSurface }[] {
  const found: { workspace: string | null; surface: TreeSurface }[] = []
  const walk = (node: unknown, ws: string | null): void => {
    if (Array.isArray(node)) {
      for (const n of node) walk(n, ws)
      return
    }
    if (node === null || typeof node !== 'object') return
    const o = node as Record<string, unknown>
    const here = typeof o.ref === 'string' && o.ref.startsWith('workspace:') ? (o.id as string) : ws
    if (typeof o.ref === 'string' && o.ref.startsWith('surface:')) found.push({ workspace: here, surface: o as unknown as TreeSurface })
    for (const v of Object.values(o)) if (typeof v === 'object') walk(v, here)
  }
  walk(t, null)
  return found
}

export async function workspaceTitle(id: string): Promise<string | undefined> {
  const t = await tree(10_000)
  for (const w of t?.windows ?? []) for (const ws of w.workspaces) if (ws.id === id) return ws.title
  return undefined
}

/**
 * The cmux workspace an agent process runs in. A chat started in a cmux
 * terminal carries CMUX_WORKSPACE_ID. A dtach chat (claude-tab, `c`) has it
 * cleared, so, as cmux-sidebar-decisions does: find the dtach master above the
 * agent, then the `dtach -a` client on the same socket, which was started in
 * the cmux terminal showing the chat; read its CMUX_WORKSPACE_ID, else match
 * its tty to a surface.
 */
export async function workspaceOf(agentPid: number): Promise<string | null> {
  const direct = await envOf(agentPid, 'CMUX_WORKSPACE_ID')
  if (direct !== null) return direct
  // cmux's `codex` shim starts Codex with every CMUX_* variable removed, so a
  // Codex in a cmux terminal is found by its terminal: the surface with its tty.
  const own = await procOf(agentPid)
  if (own !== null && own.tty !== '??') {
    const ws = await workspaceByTty(own.tty)
    if (ws !== null) return ws
  }
  let p = agentPid
  let sock: string | null = null
  for (let i = 0; i < 8 && p > 1; i += 1) {
    const proc = await procOf(p)
    if (proc === null) break
    const m = /^\S*dtach\s+-[nA]\s+(\S+)/.exec(proc.command)
    if (m !== null) {
      sock = m[1] ?? null
      break
    }
    p = proc.ppid
  }
  if (sock === null) return null
  const ps = await sh('/bin/ps', ['-ax', '-o', 'pid=,tty=,command='])
  for (const line of ps.split('\n')) {
    const m = /^\s*(\d+)\s+(\S+)\s+\S*dtach\s+-[aA]\s+(\S+)/.exec(line)
    if (m === null || m[3] !== sock || m[2] === '??') continue
    const ws = await envOf(Number(m[1]), 'CMUX_WORKSPACE_ID')
    if (ws !== null) return ws
    return workspaceByTty(m[2] ?? '')
  }
  return null
}

/** The workspace whose terminal surface has this tty (ps prints ttys007, cmux ttys007 or s007). */
async function workspaceByTty(tty: string): Promise<string | null> {
  const t = await tree(0)
  if (t === null || tty === '') return null
  const short = tty.replace(/^tty/, '')
  for (const { workspace, surface } of surfacesOf(t)) {
    if (typeof surface.tty === 'string' && surface.tty.replace(/^tty/, '') === short && workspace !== null) return workspace
  }
  return null
}

/**
 * The chat's open-decision count and highlight, as notes on its workspace: the
 * custom sidebar draws them as an orange badge and wash. `cmux-sidebar note`
 * writes them, or a `cmux-sidebar-decisions` of the person's own if there is
 * one. That script gets the chat's workspace as CMUX_WORKSPACE_ID, not the
 * viewer's, and the socket of a dtach chat, which can be open in several rows.
 */
export async function publishSidebar(workspaceId: string, decisions: number, highlight: string, socket = ''): Promise<void> {
  const script = join(homedir(), '.local/bin/cmux-sidebar-decisions')
  if (existsSync(script)) {
    await sh(script, [String(decisions), highlight], { CMUX_WORKSPACE_ID: workspaceId, CHAT_SOCKET: socket })
    return
  }
  const sidebar = join(homedir(), '.local/bin/cmux-sidebar')
  if (existsSync(sidebar)) await sh(sidebar, ['note', workspaceId, 'decisions', decisions > 0 ? String(decisions) : '', 'highlight', highlight])
}

/**
 * Tells the sidebar that none of a Claude chat's shown work is left in the pane, so the bell a
 * shown picture rings goes off. Only for a setup whose own `cmux-group.sh` hook rings one: it
 * decides whether that bell is what the row shows; `name` is the chat's dtach session.
 */
export async function endReview(name: string, chat: { sessionId: string; cwd: string; isIdle: boolean }): Promise<void> {
  const script = join(homedir(), '.claude/hooks/cmux-group.sh')
  if (!existsSync(script)) return
  await new Promise<void>(done => {
    const env = { ...process.env, CMUX_GROUP_NAME: name }
    delete (env as NodeJS.ProcessEnv).CMUX_WORKSPACE_ID // the viewer's, when a chat in cmux started it
    const child = execFile(script, ['reviewed'], { timeout: 15_000, env }, () => done())
    child.stdin?.on('error', () => {}) // it may exit before reading
    child.stdin?.end(JSON.stringify({ session_id: chat.sessionId, cwd: chat.cwd, idle: chat.isIdle }))
  })
}

let browserCache: { at: number; enabled: boolean } = { at: 0, enabled: false }

/** cmux's embedded browser can be turned off in Settings; a Dock browser then opens in the system browser instead. */
export async function isBrowserEnabled(): Promise<boolean> {
  if (Date.now() - browserCache.at < 30_000) return browserCache.enabled
  let enabled = false
  try {
    enabled = (JSON.parse(await cmux(['browser', 'status', '--json'])) as { enabled?: boolean }).enabled === true
  } catch {
    enabled = false
  }
  browserCache = { at: Date.now(), enabled }
  return enabled
}

/**
 * Dock surfaces showing a page under `prefix`, with the window each sits in. Null when cmux does
 * not answer (it can take longer than the time limit under load): that is not "none open".
 */
export async function panesAt(prefix: string): Promise<{ window: string; surface: TreeSurface }[] | null> {
  const t = await tree(0)
  if (t === null) return null
  return t.windows.flatMap(w => surfacesOf({ windows: [w] } as Tree)
    .filter(({ surface }) => typeof surface.url === 'string' && surface.url.startsWith(prefix))
    .map(({ surface }) => ({ window: w.id, surface })))
}

/**
 * Opens `url` as a tab in the Dock of the window holding `workspaceId`,
 * without taking focus. cmux 0.65's Dock belongs to the window (`dock_scope`
 * `global`), so every workspace in that window sees the same tabs. Refuses
 * while the embedded browser is off: cmux would hand the page to the system
 * browser instead, which is not a pane.
 */
export async function openDock(workspaceId: string, url: string): Promise<'opened' | 'browser-off' | 'failed'> {
  if (!(await isBrowserEnabled())) return 'browser-off'
  const out = await cmux(['new-surface', '--type', 'browser', '--placement', 'dock', '--workspace', workspaceId, '--url', url, '--focus', 'false', '--json'])
  try {
    const r = JSON.parse(out) as { opened_externally?: boolean; dock_surface_id?: string | null }
    if (r.opened_externally === true) return 'browser-off'
    return typeof r.dock_surface_id === 'string' ? 'opened' : 'failed'
  } catch {
    return 'failed'
  } finally {
    treeCache.at = 0
  }
}

/**
 * The windows whose Dock is open on a tab whose URL starts with `prefix` (that tab selected and
 * the right sidebar showing the Dock), so a caller can close the Dock only where the person is
 * looking at that page.
 */
export async function docksShowing(prefix: string): Promise<string[]> {
  const t = await tree(0)
  if (t === null) return []
  const out: string[] = []
  for (const w of t.windows) {
    const isShown = surfacesOf({ windows: [w] } as Tree).some(({ surface }) =>
      surface.selected_in_pane === true &&
      typeof surface.url === 'string' && surface.url.startsWith(prefix))
    if (!isShown) continue
    try {
      const m = JSON.parse(await cmux(['right-sidebar', 'mode', '--window', w.id])) as { visible?: boolean; mode?: string }
      if (m.visible === true && m.mode === 'dock') out.push(w.id)
    } catch { /* no answer: leave this window alone */ }
  }
  return out
}

/** Selects a workspace in its window, as a click on its sidebar row would. */
export async function selectWorkspace(workspaceId: string): Promise<boolean> {
  const out = await cmux(['select-workspace', '--workspace', workspaceId])
  treeCache.at = 0
  return /^OK/m.test(out)
}

/** Shows the Dock in a window if it is hidden or on another right-sidebar mode, without taking focus. */
export async function showDock(windowId: string): Promise<void> {
  try {
    const m = JSON.parse(await cmux(['right-sidebar', 'mode', '--window', windowId])) as { visible?: boolean; mode?: string }
    if (m.visible === true && m.mode === 'dock') return
  } catch { /* unknown: show it */ }
  await cmux(['right-sidebar', 'set', 'dock', '--no-focus', '--window', windowId])
}

export async function hideDock(windowId: string): Promise<void> {
  await cmux(['right-sidebar', 'hide', '--window', windowId])
}

/** Closes one surface. cmux refuses a surface given without its window or workspace. */
export async function closeSurface(ref: string, windowId: string): Promise<void> {
  await cmux(['close-surface', '--window', windowId, '--surface', ref])
  treeCache.at = 0
}

/**
 * The dtach chat an agent runs in: the socket of the dtach master above it,
 * when that socket sits in the claude-sessions folder that claude-tab, `c`
 * and codex-tab use. Its file name is the NAME chat-say takes. Found from the
 * live process, not from a saved record, so a name reused by a newer chat
 * never receives text meant for an older one.
 */
export async function dtachNameOf(agentPid: number): Promise<{ name: string; socket: string } | null> {
  let p = agentPid
  for (let i = 0; i < 8 && p > 1; i += 1) {
    const proc = await procOf(p)
    if (proc === null) return null
    const m = /^\S*dtach\s+-[nA]\s+(\S+)/.exec(proc.command)
    if (m !== null) {
      const socket = m[1] ?? ''
      const dir = `${process.env.XDG_RUNTIME_DIR ?? '/tmp'}/claude-sessions/`
      return socket.startsWith(dir) && !socket.slice(dir.length).includes('/') ? { name: socket.slice(dir.length), socket } : null
    }
    p = proc.ppid
  }
  return null
}

/**
 * The dtach sockets a workspace's terminals are attached to (`dtach -a SOCK` on the surface's
 * tty). One chat can show in several workspaces (a sidebar group's header and its row), and only
 * one of them is the workspace a chat record names, so the selected workspace is matched to its
 * chat through the socket it attaches to.
 */
export async function attachedSockets(workspaceId: string): Promise<string[]> {
  const t = await tree(900)
  if (t === null) return []
  const ttys = new Set<string>()
  for (const w of t.windows) for (const ws of w.workspaces) {
    if (ws.id !== workspaceId) continue
    for (const { surface } of surfacesOf({ windows: [{ ...w, workspaces: [ws] }] } as Tree)) {
      if (typeof surface.tty === 'string' && surface.tty !== '') ttys.add(surface.tty.replace(/^\/dev\//, '').replace(/^tty/, ''))
    }
  }
  if (ttys.size === 0) return []
  const out = await sh('/bin/ps', ['-o', 'command=', '-t', [...ttys].join(',')])
  const socks: string[] = []
  for (const line of out.split('\n')) {
    const m = /\bdtach\s+-a\s+(\S+)/.exec(line)
    if (m?.[1] !== undefined) socks.push(m[1])
  }
  return socks
}

/** The terminal surface (and its workspace) whose tty is the agent's own: a chat typed straight into a cmux terminal. */
export async function surfaceOfPid(agentPid: number): Promise<{ workspace: string; surface: string } | null> {
  const own = await procOf(agentPid)
  if (own === null || own.tty === '??') return null
  const t = await tree(0)
  if (t === null) return null
  const short = own.tty.replace(/^tty/, '')
  for (const { workspace, surface } of surfacesOf(t)) {
    if (workspace !== null && typeof surface.tty === 'string' && surface.tty.replace(/^tty/, '') === short) return { workspace, surface: surface.id }
  }
  return null
}

const SHOW_URL = [process.env.CMUX_ATTENTION_SHOW_URL, join(homedir(), '.local/bin/show-url')]
  .find((p): p is string => p !== undefined && p !== '' && existsSync(p))

/**
 * Opens a web page in the person's own browser. A `show-url` of the person's own is
 * used if there is one; without it, `open` uses the default browser. Web addresses only,
 * so a link in a pin cannot start an app or open a file.
 */
export async function browse(address: string): Promise<boolean> {
  let url: URL
  try { url = new URL(address) } catch { return false }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
  try {
    await run(SHOW_URL ?? '/usr/bin/open', [url.href], { timeout: 15_000 })
    return true
  } catch { return false }
}

const CHAT_SAY = [process.env.CMUX_ATTENTION_CHAT_SAY, join(homedir(), '.local/bin/chat-say')]
  .find((p): p is string => p !== undefined && p !== '' && existsSync(p))

/**
 * Types `text` into a live chat and sends it, as if the person had typed it;
 * with `enter` false it stays unsent in the message box. A dtach chat goes
 * through chat-say (a bracketed paste, then Enter unless --no-enter). A chat
 * with no dtach socket goes through `cmux send` to the terminal showing it,
 * which refuses when a draft or a dialog is open there.
 */
export async function sayToChat(agentPid: number, text: string, enter = true): Promise<{ ok: true; via: string } | { ok: false; reason: string }> {
  if (!isAlive(agentPid)) return { ok: false, reason: 'the chat has ended' }
  const d = await dtachNameOf(agentPid)
  if (d !== null) {
    if (CHAT_SAY === undefined) return { ok: false, reason: 'chat-say is not installed' }
    try {
      await run(CHAT_SAY, [...(enter ? [] : ['--no-enter']), d.name, text], { timeout: 10_000, env: { ...process.env } })
      return { ok: true, via: `chat-say ${d.name}` }
    } catch (e) {
      return { ok: false, reason: `chat-say failed: ${String((e as { stderr?: string }).stderr ?? (e as Error).message).trim()}` }
    }
  }
  const s = await surfaceOfPid(agentPid)
  if (s === null || CMUX === undefined) return { ok: false, reason: 'the chat is in no dtach session and no cmux terminal' }
  try {
    await run(CMUX, ['send', '--workspace', s.workspace, '--surface', s.surface, '--', `${text.replace(/\\/g, '\\\\')}${enter ? '\\r' : ''}`], { timeout: 8000, env: { ...process.env, CMUX_QUIET: '1' } })
    return { ok: true, via: `cmux send ${s.surface}` }
  } catch (e) {
    return { ok: false, reason: `cmux send refused: ${String((e as { stderr?: string }).stderr ?? (e as Error).message).trim()}` }
  }
}

/**
 * The cmux terminal showing a chat, preferring one in `prefer` (the chat's own workspace): for a
 * dtach chat the surface whose tty runs `dtach -a SOCKET`, else the surface the agent runs in.
 */
export async function viewerOf(agentPid: number, prefer?: string): Promise<{ workspace: string; surface: string } | null> {
  const d = await dtachNameOf(agentPid)
  if (d === null) return surfaceOfPid(agentPid)
  const t = await tree(0)
  if (t === null) return null
  const byTty = new Map<string, { workspace: string; surface: string }>()
  for (const { workspace, surface } of surfacesOf(t)) {
    if (workspace !== null && typeof surface.tty === 'string' && surface.tty !== '') byTty.set(surface.tty.replace(/^\/dev\//, '').replace(/^tty/, ''), { workspace, surface: surface.id })
  }
  if (byTty.size === 0) return null
  const out = await sh('/bin/ps', ['-o', 'tty=,command=', '-t', [...byTty.keys()].join(',')])
  const hits: { workspace: string; surface: string }[] = []
  for (const line of out.split('\n')) {
    const m = /^\s*(\S+)\s.*\bdtach\s+-a\s+(\S+)/.exec(line)
    const v = m !== null && m[2] === d.socket ? byTty.get((m[1] ?? '').replace(/^tty/, '')) : undefined
    if (v !== undefined) hits.push(v)
  }
  return hits.find(h => h.workspace === prefer) ?? hits[0] ?? null
}

/** Brings a chat's terminal to the front: selects its workspace, then its tab. */
export async function focusChat(agentPid: number, prefer?: string): Promise<boolean> {
  const v = await viewerOf(agentPid, prefer)
  if (v === null) return prefer !== undefined && await selectWorkspace(prefer)
  await selectWorkspace(v.workspace)
  return /^OK/m.test(await cmux(['focus-panel', '--panel', v.surface, '--workspace', v.workspace]))
}

/** True while cmux is the frontmost app, so its selected tab is on the person's screen. */
export async function isCmuxFront(): Promise<boolean> {
  try {
    const asn = (await sh('/usr/bin/lsappinfo', ['front'])).trim()
    return asn !== '' && (await sh('/usr/bin/lsappinfo', ['info', '-only', 'bundleid', asn])).includes('"com.cmuxterm.app"')
  } catch { return false }
}

/** The text in a terminal's visible viewport, where the person has scrolled it to. */
export async function readScreen(surfaceId: string): Promise<string> {
  try { return await cmux(['read-screen', '--surface', surfaceId]) } catch { return '' }
}
