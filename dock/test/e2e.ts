// End to end, against a second viewer on its own port and state folder, so
// the real pane is never touched:
//
//   1. Claude Code (`claude -p`) and Codex (`codex exec`) each pin an answer and
//      a decision and show an image (with a before) and a video, through the
//      registered stdio server and the real hooks in ~/.claude/settings.json
//      and ~/.codex/config.toml.
//   2. Each chat is resumed with "`1 yes": the prompt hook must hand the agent
//      the open-items note, and the agent must clear the decision.
//   3. The pane opens in the cmux Dock (embedded browser switched on for the
//      run if it was off, then put back), and the pane is screenshotted at 2x:
//      shared All, one chat's tab, per-chat mode and a before/after compare.
//
//   node test/e2e.ts                 everything (2 Claude runs, 2 Codex runs)
//   node test/e2e.ts --check-only    step 3's checks and screenshots on the last run's state
//   node test/e2e.ts --no-dock       skip opening the cmux Dock
//   node test/e2e.ts --no-codex      Claude only (Codex runs are budgeted)

import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, openSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { webkit, type Page } from 'playwright-core'
import { makeFixtures } from './fixtures.ts'

const ROOT = join(tmpdir(), 'cmux-attention-e2e')
const STATE = join(ROOT, 'e2e-state')
const SHOTS = join(ROOT, 'shots')
const PORT = '47393'
const BASE = `http://127.0.0.1:${PORT}`
const BIN = join(import.meta.dirname, '..', 'bin', 'cmux-attention')
const CLAUDE = process.env.CMUX_ATTENTION_CLAUDE ?? 'claude'
const CMUX = '/Applications/cmux.app/Contents/Resources/bin/cmux'
const ENV = {
  ...process.env,
  CMUX_ATTENTION_STATE_DIR: STATE,
  CMUX_ATTENTION_PORT: PORT,
  CMUX_ATTENTION_CONFIG: join(STATE, 'config.json'),
  CMUX_ATTENTION_AUTOOPEN: '0',
  CMUX_QUIET: '1',
}
const args = new Set(process.argv.slice(2))
const failures: string[] = []

function check(ok: boolean, what: string): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`)
  if (!ok) failures.push(what)
}

function run(cmd: string, argv: string[], timeoutMs = 300_000): string {
  return execFileSync(cmd, argv, { env: ENV, cwd: ROOT, timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
}

type Chat = { key: string; agent: string; title: string; pins: { id: string; kind: string; topic: string }[]; shows: { id: string; tool: string; title: string; compare?: unknown }[] }
async function state(): Promise<Chat[]> {
  return ((await (await fetch(`${BASE}/api/state`)).json()) as { chats: Chat[] }).chats
}

function prompt(agent: string, f: Record<string, string>): string {
  return [
    `This is an automated test of the cmux-attention MCP tools. Make exactly these four tool calls, in order, then reply with the single word done.`,
    `1) pin_item with kind "answer", topic "e2e ${agent} answer", question "What is 2+2?", body "**4**, from the ${agent} e2e run."`,
    `2) pin_item with kind "decision", topic "e2e ${agent} decision", question "Ship the ${agent} e2e build?", body "- **A.** ship it (recommended)\\n- **B.** wait a day"`,
    `3) show_image with path "${f['after.png']}", compare "${f['before.png']}", title "${agent} e2e form", changes [{"title": "Inline hint under the email field"}], summary [{"label": "Form checks", "ok": true, "passed": 2, "total": 2}]`,
    `4) show_video with path "${f['after.mp4']}", title "${agent} e2e run", changes [{"title": "Hint appears", "at": 2}], checks [{"name": "The hint appears within 300 ms of leaving the field (measured 120 ms).", "ok": true, "at": 2}]`,
  ].join('\n')
}

const ACK = 'The decision you pinned: `1 yes, ship it. Do whatever the notes on this message ask with the cmux-attention tools, then reply with the single word done.'
const TOOLS = ['pin_item', 'clear_items', 'highlight_chat', 'show_image', 'show_video', 'show_audio', 'show_document', 'show_html'].map(t => `mcp__cmux-attention__${t}`).join(',')
const MCP = JSON.stringify({ mcpServers: { 'cmux-attention': { command: BIN, args: ['mcp'] } } })

function claude(text: string, resume?: string): string {
  const out = run(CLAUDE, ['-p', text, '--strict-mcp-config', '--mcp-config', MCP, '--allowedTools', TOOLS, '--output-format', 'json', ...(resume ? ['--resume', resume] : [])])
  return (JSON.parse(out) as { session_id: string }).session_id
}

function codex(text: string, resume?: string): string {
  const env = `{CMUX_ATTENTION_STATE_DIR="${STATE}",CMUX_ATTENTION_PORT="${PORT}",CMUX_ATTENTION_CONFIG="${join(STATE, 'config.json')}",CMUX_ATTENTION_AUTOOPEN="0"}`
  const common = ['--skip-git-repo-check', '--dangerously-bypass-hook-trust', '--json', '-c', `mcp_servers.cmux-attention.command="${BIN}"`, '-c', `mcp_servers.cmux-attention.env=${env}`]
  // Not the cmux shim on PATH: it drops every CMUX_* variable, the test's port and state folder included.
  const out = run('/opt/homebrew/bin/codex', resume ? ['exec', 'resume', ...common, resume, text] : ['exec', ...common, text], 600_000)
  for (const line of out.split('\n')) {
    try {
      const ev = JSON.parse(line) as { type?: string; thread_id?: string }
      if (ev.type === 'thread.started' && ev.thread_id) return ev.thread_id
    } catch {
      // not an event line
    }
  }
  return resume ?? ''
}

async function startViewer(): Promise<void> {
  mkdirSync(STATE, { recursive: true })
  const log = openSync(join(STATE, 'viewer.log'), 'a')
  const child = spawn(process.execPath, ['--no-warnings', join(import.meta.dirname, '..', 'src', 'cli.ts'), 'serve'], { env: ENV, detached: true, stdio: ['ignore', log, log] })
  child.unref()
  for (let i = 0; i < 50; i += 1) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) return
    } catch {
      // not up yet
    }
    await new Promise(r => setTimeout(r, 100))
  }
  throw new Error('test viewer did not start')
}

function stopViewer(): void {
  try {
    process.kill(Number(readFileSync(join(STATE, 'viewer.pid'), 'utf8')), 'SIGTERM')
  } catch {
    // none running
  }
}

async function agents(): Promise<void> {
  stopViewer()
  rmSync(STATE, { recursive: true, force: true })
  mkdirSync(STATE, { recursive: true })
  const f = await makeFixtures(join(ROOT, 'fixtures'))
  await startViewer()

  console.log('-- Claude Code run')
  const cs = claude(prompt('claude', f))
  const withCodex = !args.has('--no-codex')
  console.log(withCodex ? '-- Codex run' : '-- Codex skipped')
  const xs = withCodex ? codex(prompt('codex', f)) : ''
  let chats = await state()
  for (const agent of withCodex ? ['claude', 'codex'] : ['claude']) {
    const c = chats.find(x => x.agent === agent)
    check(c !== undefined, `${agent}: a chat exists for the run`)
    if (c === undefined) continue
    check(c.pins.some(p => p.kind === 'answer' && p.id === 'A1' && p.topic === `e2e ${agent} answer`), `${agent}: answer pinned as A1`)
    check(c.pins.some(p => p.kind === 'decision' && p.id === 'D1' && p.topic === `e2e ${agent} decision`), `${agent}: decision pinned as \`1`)
    check(c.shows.some(s => s.tool === 'image' && s.compare !== undefined), `${agent}: image shown with its before`)
    check(c.shows.some(s => s.tool === 'video'), `${agent}: video shown`)
  }
  check(chats.find(c => c.agent === 'claude')?.key === `claude:${cs}`, 'claude: chat keyed by the session id claude -p reported')
  if (withCodex) check(chats.find(c => c.agent === 'codex')?.key === `codex:${xs}`, 'codex: chat keyed by the thread id codex exec reported')

  console.log('-- resume both with "`1 yes"')
  claude(ACK, cs)
  if (withCodex) codex(ACK, xs)
  chats = await state()
  const log = readFileSync(join(STATE, 'viewer.log'), 'utf8')
  for (const [agent, id] of withCodex ? [['claude', cs], ['codex', xs]] as const : [['claude', cs]] as const) {
    check(log.includes(`prompt note for ${agent}:${id}`), `${agent}: the prompt hook handed the agent the open-items note`)
    const c = chats.find(x => x.key === `${agent}:${id}`)
    check(c !== undefined && !c.pins.some(p => p.id === 'D1'), `${agent}: the agent cleared \`1 after "\`1 yes"`)
  }
}

async function page(url: string, width = 520): Promise<{ p: Page; close: () => Promise<void> }> {
  const browser = await webkit.launch({ headless: true })
  const p = await browser.newPage({ viewport: { width, height: 1000 }, deviceScaleFactor: 2, colorScheme: 'dark' })
  await p.goto(url)
  await p.waitForSelector('main > *')
  await p.waitForTimeout(800)
  return { p, close: () => browser.close() }
}

async function pane(): Promise<void> {
  mkdirSync(SHOTS, { recursive: true })
  const chats = await state()
  const claudeChat = chats.find(c => c.agent === 'claude')
  const codexChat = chats.find(c => c.agent === 'codex')
  if (claudeChat === undefined || codexChat === undefined) {
    check(false, 'both chats present for the pane checks')
    return
  }
  // Every run's ack leaves the answer, which keeps both chats in the pane.
  const text = async (p: Page) => (await p.locator('main').innerText()).replace(/\s+/g, ' ')

  const all = await page(`${BASE}/`)
  const tabs = await all.p.locator('.tab').allInnerTexts()
  check(tabs.length === 3 && /All/.test(tabs[0] ?? ''), `shared: tabs are All plus one per chat (${tabs.map(t => t.replace(/\s+/g, ' ')).join(' | ')})`)
  check((await all.p.locator('.tab[aria-selected="true"]').innerText()).includes('All'), 'shared: All is selected by default')
  const allText = await text(all.p)
  check(allText.includes('e2e claude answer') && allText.includes('e2e codex answer'), 'shared All: both chats\' answers listed')
  check(allText.includes('claude e2e form') && allText.includes('codex e2e run'), 'shared All: both chats\' shown work listed')
  await all.p.screenshot({ path: join(SHOTS, 'shared-all.png'), fullPage: true })
  await all.close()

  const one = await page(`${BASE}/?tab=${encodeURIComponent(claudeChat.key)}`)
  const oneText = await text(one.p)
  check(oneText.includes('e2e claude answer') && !oneText.includes('e2e codex answer'), 'shared, Claude tab: only the Claude chat\'s items')
  await one.p.screenshot({ path: join(SHOTS, 'shared-claude-tab.png'), fullPage: true })
  await one.close()

  const per = await page(`${BASE}/?chat=${encodeURIComponent(codexChat.key)}`)
  const perText = await text(per.p)
  check(await per.p.locator('.tabs').isHidden(), 'per-chat: no tab strip')
  check(perText.includes('e2e codex answer') && !perText.includes('e2e claude answer'), 'per-chat: only the Codex chat\'s items')
  await per.p.screenshot({ path: join(SHOTS, 'per-chat-codex.png'), fullPage: true })
  await per.close()

  const cmp = await page(`${BASE}/?tab=${encodeURIComponent(claudeChat.key)}`, 760)
  const card = cmp.p.locator('article.shown', { hasText: 'claude e2e form' })
  await card.locator('.seg button', { hasText: 'Side by side' }).click()
  await cmp.p.waitForTimeout(500)
  check((await card.locator('.pair img').count()) === 2, 'compare: side by side draws both images')
  await card.screenshot({ path: join(SHOTS, 'compare-side.png') })
  await card.locator('.seg button', { hasText: 'Slider' }).click()
  await cmp.p.waitForTimeout(300)
  const slider = card.locator('.slider')
  const box = await slider.boundingBox()
  if (box !== null) await cmp.p.mouse.click(box.x + box.width * 0.3, box.y + box.height / 2)
  check((await slider.getAttribute('aria-valuenow')) === '30', 'compare: the slider follows a click at 30%')
  await card.screenshot({ path: join(SHOTS, 'compare-slider.png') })
  const zoom = await cmp.p.evaluate(async () => {
    const img = document.querySelector<HTMLImageElement>('article.shown .slider img')
    return img === null ? 0 : img.naturalWidth
  })
  check(zoom === 960, `compare: the image is served at its full 2x size (${zoom} px wide)`)
  await cmp.close()
}

/** Opens the pane in the window's Dock from a throwaway workspace, checks cmux lists it, then closes everything it opened. */
async function dock(): Promise<void> {
  const chats = await state()
  const c = chats.find(x => x.agent === 'claude')
  if (c === undefined) return
  const wasOn = (JSON.parse(run(CMUX, ['browser', 'status', '--json'])) as { enabled: boolean }).enabled
  const ws = run(CMUX, ['new-workspace', '--name', 'cmux-attention-e2e', '--focus', 'false', '--cwd', ROOT]).trim().split(/\s+/).pop() ?? ''
  try {
    if (!wasOn) run(CMUX, ['browser', 'enable'])
    const note = run(BIN, ['open', c.key, '--workspace', ws]).trim()
    check(note === 'open', `dock: cmux-attention open answered "${note}"`)
    let found: { ref: string; url: string; scope?: string }[] = []
    const walk = (n: unknown): void => {
      if (Array.isArray(n)) return n.forEach(walk)
      if (n === null || typeof n !== 'object') return
      const o = n as Record<string, unknown>
      if (typeof o.url === 'string' && o.url.startsWith(`${BASE}/`) && typeof o.ref === 'string') found.push({ ref: o.ref, url: o.url, scope: o.dock_scope as string | undefined })
      Object.values(o).forEach(walk)
    }
    // A new browser tab reports its url only once the page starts loading.
    for (let i = 0; i < 40 && found.length === 0; i += 1) {
      await new Promise(r => setTimeout(r, 250))
      found = []
      walk(JSON.parse(run(CMUX, ['tree', '--all', '--json', '--id-format', 'both'])) as unknown)
    }
    check(found.length === 1 && found[0]?.scope !== undefined, `dock: cmux lists one Dock browser tab on the pane (${found.map(x => `${x.ref} ${x.scope} ${x.url}`).join(', ')})`)
    for (const s of found) run(CMUX, ['close-surface', '--surface', s.ref])
  } finally {
    // Whatever happened above, leave no tab of the test pane in his Dock.
    const left = run(CMUX, ['tree', '--all']).split('\n').filter(l => l.includes(`${BASE}/`))
    for (const l of left) {
      const ref = /surface:\d+/.exec(l)?.[0]
      if (ref !== undefined) run(CMUX, ['close-surface', '--surface', ref])
    }
    if (!wasOn) run(CMUX, ['browser', 'disable'])
    if (ws !== '') run(CMUX, ['close-workspace', '--workspace', ws])
  }
  const after = (JSON.parse(run(CMUX, ['browser', 'status', '--json'])) as { enabled: boolean }).enabled
  check(after === wasOn, `dock: cmux's embedded browser setting is back to ${wasOn ? 'on' : 'off'}`)
}

if (!args.has('--check-only')) await agents()
else if (!existsSync(join(STATE, 'viewer.pid')) || !(await fetch(`${BASE}/api/health`).then(r => r.ok, () => false))) await startViewer()
await pane()
if (!args.has('--no-dock') && !args.has('--check-only')) await dock()
console.log(failures.length === 0 ? '\nALL PASS' : `\n${failures.length} FAILED:\n- ${failures.join('\n- ')}`)
process.exitCode = failures.length === 0 ? 0 : 1
