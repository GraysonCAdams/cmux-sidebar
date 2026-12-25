// The card being looked at is left alone: updates from other chats neither reload its web page nor
// move it, and a web page's card opens it in the browser from its top right corner. Runs a private
// viewer on its own port and state, so it never touches the live one:
// node test/hold.e2e.ts [screenshot folder]

import { spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { webkit } from 'playwright-core'

const STATE = mkdtempSync(join(tmpdir(), 'ca-hold-'))
const SHOTS = process.argv[2]
const PORT = '47399'
const BASE = `http://127.0.0.1:${PORT}`
const LOG = join(STATE, 'opened')
const SHOW = join(STATE, 'show-url')
writeFileSync(SHOW, `#!/bin/sh\necho "$1" >> "${LOG}"\n`)
chmodSync(SHOW, 0o755)
const file = (name: string, text: string): string => { const f = join(STATE, name); writeFileSync(f, text); return f }
const svg = (name: string, w: number, h: number): string => file(name, `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#4385be"/></svg>`)
const page = file('player.html', '<body style="margin:0;background:#111;color:#eee;font:32px sans-serif"><h1>Player</h1><button>Play</button></body>')
const env = { ...process.env, CMUX_ATTENTION_STATE_DIR: STATE, CMUX_ATTENTION_PORT: PORT, CMUX_ATTENTION_CONFIG: join(STATE, 'config.json'), CMUX_ATTENTION_AUTOOPEN: '0', CMUX_ATTENTION_SHOW_URL: SHOW, CMUX_QUIET: '1' }
const child = spawn(process.execPath, ['--no-warnings', join(import.meta.dirname, '..', 'src', 'cli.ts'), 'serve'], { env, stdio: 'ignore' })

let failed = 0
const check = (ok: boolean, what: string): void => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed += 1 }
const opened = (): string[] => (existsSync(LOG) ? readFileSync(LOG, 'utf8').trim().split('\n') : [])

async function tool(session: string, name: string, args: Record<string, unknown>): Promise<string> {
  const token = readFileSync(join(STATE, 'token'), 'utf8').trim()
  const r = await fetch(`${BASE}/api/tool`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ca-token': token },
    body: JSON.stringify({ name, args, identity: { agent: 'codex', sessionId: session, cwd: `/tmp/${session}` } }) })
  return (await r.json() as { text: string }).text
}
const answer = (session: string, topic: string): Promise<string> => tool(session, 'pin_item', { kind: 'answer', topic, question: `q ${topic}`, body: 'A few words.\n\nAnd a few more.' })

try {
  for (let i = 0; i < 50; i += 1) { try { if ((await fetch(`${BASE}/api/health`)).ok) break } catch { /* not up */ } await new Promise(r => setTimeout(r, 100)) }
  await tool('older', 'show_image', { path: svg('older.svg', 900, 900), title: 'Older picture' })
  await tool('player', 'show_html', { path: page, title: 'Player page' })
  await answer('first', 'first answer')
  const browser = await webkit.launch({ headless: true })
  const p = await browser.newPage({ viewport: { width: 640, height: 700 }, deviceScaleFactor: 2, colorScheme: 'dark' })
  let loads = 0
  p.on('request', r => { if (r.url().includes('player.html')) loads += 1 })
  await p.goto(BASE)
  const card = p.locator('article', { hasText: 'Player page' })
  await card.locator('iframe').waitFor()
  await p.waitForTimeout(500)
  const shot = async (name: string): Promise<void> => { if (SHOTS) await p.screenshot({ path: join(SHOTS, `${name}.png`) }) }
  await shot('top')

  /** Runs `change` and returns how far the named card strayed, at worst, in any painted frame. */
  const strayed = async (title: string, change: () => Promise<unknown>): Promise<number> => {
    await p.evaluate(t => {
      const w = window as unknown as { far: number; on: boolean }
      const top = (): number | undefined => [...document.querySelectorAll('article')].find(a => a.innerText.includes(t))?.getBoundingClientRect().top
      const was = top() ?? NaN
      w.far = 0
      w.on = true
      // Read where a frame is painted: a size observer made after the pane's own runs once layout
      // and the pane's correction are done. requestAnimationFrame would read before both.
      const probe = document.body.appendChild(document.createElement('i'))
      probe.style.cssText = 'position:fixed;visibility:hidden;width:1px;height:1px'
      new ResizeObserver(() => { const now = top(); w.far = Math.max(w.far, now === undefined ? 9999 : Math.abs(now - was)) }).observe(probe)
      const step = (n: number): void => { probe.style.width = `${1 + n % 2}px`; if (w.on) requestAnimationFrame(() => step(n + 1)); else probe.remove() }
      step(1)
    }, title)
    await change()
    await p.waitForTimeout(700)
    return await p.evaluate(() => { const w = window as unknown as { far: number; on: boolean }; w.on = false; return Math.round(w.far) })
  }

  // ---- the page in the card keeps running
  const inner = (): Promise<unknown> => p.frames().find(f => f.url().includes('player.html'))!.evaluate(() => (window as unknown as { mark?: number }).mark)
  await p.frames().find(f => f.url().includes('player.html'))!.evaluate(() => { (window as unknown as { mark: number }).mark = 7 })
  await card.evaluate(el => {
    const w = window as unknown as { pulled: number }
    w.pulled = 0
    new MutationObserver(all => { for (const m of all) for (const n of m.removedNodes) if (n.contains(el)) w.pulled += 1 }).observe(document.body, { childList: true, subtree: true })
  })
  const before = loads
  await p.evaluate(() => scrollTo(0, 150))
  await p.waitForTimeout(100)
  let far = await strayed('Player page', () => answer('second', 'second answer'))
  check(loads === before && await inner() === 7, `another chat's update leaves the page running (${loads - before} reloads)`)
  check(await p.evaluate(() => (window as unknown as { pulled: number }).pulled) === 0, 'and its card is never taken out of the list')
  check(far <= 1, `a new answer above does not move the card (${far} px)`)

  // ---- it stays put while the list changes around it
  far = await strayed('Player page', () => tool('picture', 'show_image', { path: svg('newer.svg', 800, 500), title: 'Newer picture' }))
  check(far <= 1, `nor does a picture shown above it, as it loads (${far} px)`)
  await shot('held')
  const pill = p.locator('#above')
  check(await pill.count() === 1 && await pill.isVisible(), 'cards that arrived out of sight above are announced')
  far = await strayed('Player page', () => tool('picture', 'clear_items', { ids: ['#1'], reason: 'acked' }))
  check(far <= 1, `nor does a card above going away (${far} px)`)
  far = await strayed('Player page', async () => { await answer('third', 'third answer'); await tool('older', 'show_image', { path: svg('older2.svg', 900, 300), title: 'Older again', previous: '#1' }) })
  check(far <= 1, `nor does a card below moving above it (${far} px)`)
  check(loads === before && await inner() === 7, `the page ran through all of it (${loads - before} reloads)`)

  // ---- a new version replaces what is on screen, in place
  const top = await card.evaluate(el => el.getBoundingClientRect().top)
  await tool('player', 'show_html', { path: page, title: 'Player page', previous: '#1' })
  await p.waitForTimeout(700)
  const top2 = await card.evaluate(el => el.getBoundingClientRect().top)
  check(await card.locator('.versions').count() === 1 && Math.abs(top2 - top) <= 1, `a new version of the card takes its place on screen (${Math.round(Math.abs(top2 - top))} px)`)

  // ---- opening a pin keeps it under the pointer
  await p.evaluate(() => scrollTo(0, 0))
  await p.waitForTimeout(100)
  await answer('two', 'pin one')
  await answer('two', 'pin two')
  await p.waitForTimeout(500)
  const folded = p.locator('article.answer:not(.is-open)').last()
  const name = await folded.locator('.topic').innerText()
  far = await strayed(name, () => folded.locator('.card-head').click())
  check(far <= 1, `a tapped answer opens where it is (${far} px)`)

  // ---- the pill leads to the new cards and goes away
  await p.evaluate(() => scrollTo(0, 400))
  await p.waitForTimeout(100)
  await answer('late', 'late answer')
  await p.waitForTimeout(500)
  const said = await pill.count() === 1 && await pill.isVisible()
  if (said) await pill.click()
  await p.waitForTimeout(300)
  check(said && await p.evaluate(() => pageYOffset) === 0 && !(await pill.isVisible()), 'a tap on the announcement goes to the top and it goes away')

  // ---- at the top with nobody in the pane, what is new comes into view
  const p2 = await browser.newPage({ viewport: { width: 640, height: 700 } })
  await p2.goto(BASE)
  await p2.waitForSelector('article')
  await p2.waitForTimeout(400)
  await tool('ask', 'pin_item', { kind: 'decision', topic: 'fresh question', question: 'q', body: 'a or b', options: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }] })
  await p2.waitForTimeout(600)
  check(await p2.evaluate(() => pageYOffset) === 0 && await p2.locator('article', { hasText: 'fresh question' }).isVisible(), 'a pane left at the top shows a new decision at once')

  // ---- the button
  await p2.close()
  const open = card.locator('a', { hasText: 'Open in browser' })
  const has = await open.count() === 1
  if (has) {
    const [b, f] = [(await open.boundingBox())!, (await card.locator('.html-frame').boundingBox())!]
    check(b.y + b.height <= f.y + 1 && Math.abs(b.x + b.width - (f.x + f.width)) <= 8, 'Open in browser sits at the top right of the page')
    await open.click()
    for (let i = 0; i < 50 && opened().length === 0; i += 1) await p.waitForTimeout(100)
  }
  check(has && opened().at(-1)?.startsWith(`${BASE}/raw/`) === true, `and opens the page there (${opened().at(-1)})`)
  await browser.close()
} finally {
  child.kill()
}
process.exit(failed === 0 ? 0 : 1)
