// A link clicked in the pane goes to the person's browser (a stand-in here) and opens no page of
// its own, which cmux would show as another Dock tab. Runs a private viewer on its own port and
// state, so it never touches the live one: node test/links.e2e.ts

import { spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { webkit } from 'playwright-core'

const STATE = mkdtempSync(join(tmpdir(), 'ca-links-'))
const PORT = '47396'
const BASE = `http://127.0.0.1:${PORT}`
const LOG = join(STATE, 'opened')
const SHOW = join(STATE, 'show-url')
writeFileSync(SHOW, `#!/bin/sh\necho "$1" >> "${LOG}"\n`)
chmodSync(SHOW, 0o755)
writeFileSync(join(STATE, 'page.html'), '<p>mockup</p>')
const env = { ...process.env, CMUX_ATTENTION_STATE_DIR: STATE, CMUX_ATTENTION_PORT: PORT, CMUX_ATTENTION_CONFIG: join(STATE, 'config.json'), CMUX_ATTENTION_AUTOOPEN: '0', CMUX_ATTENTION_SHOW_URL: SHOW, CMUX_QUIET: '1' }
const child = spawn(process.execPath, ['--no-warnings', join(import.meta.dirname, '..', 'src', 'cli.ts'), 'serve'], { env, stdio: 'ignore' })

let failed = 0
const check = (ok: boolean, what: string): void => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed += 1 }
const opened = (): string[] => (existsSync(LOG) ? readFileSync(LOG, 'utf8').trim().split('\n') : [])

async function tool(name: string, args: Record<string, unknown>): Promise<void> {
  const token = readFileSync(join(STATE, 'token'), 'utf8').trim()
  await fetch(`${BASE}/api/tool`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ca-token': token },
    body: JSON.stringify({ name, args, identity: { agent: 'codex', sessionId: 's', cwd: '/tmp' } }) })
}

try {
  for (let i = 0; i < 50; i += 1) { try { if ((await fetch(`${BASE}/api/health`)).ok) break } catch { /* not up */ } await new Promise(r => setTimeout(r, 100)) }
  await tool('pin_item', { kind: 'decision', topic: 'links', question: 'q', body: '[site](https://example.com/a?b=1&c=2) and [app](ssh://example.com)', options: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }] })
  await tool('show_html', { path: join(STATE, 'page.html'), title: 'A mockup' })
  const browser = await webkit.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 520, height: 1200 } })
  const p = await context.newPage()
  await p.goto(BASE)
  const site = p.locator('a', { hasText: 'site' }).first()
  await site.click()
  await site.click({ button: 'middle' })
  await site.click({ modifiers: ['Meta'] })
  await p.waitForTimeout(500)
  check(opened().length === 3 && opened().every(u => u === 'https://example.com/a?b=1&c=2'), `a click, a middle click and a Cmd-click each open the page in the browser (${opened().join(' ')})`)
  await p.locator('a', { hasText: 'Open in browser' }).first().click()
  await p.waitForTimeout(500)
  check(opened().at(-1)?.startsWith(`${BASE}/raw/`) === true, `Open in browser opens the mockup in the browser (${opened().at(-1)})`)
  const n = opened().length
  await p.locator('a', { hasText: 'app' }).first().click()
  await p.waitForTimeout(300)
  check(opened().length === n, 'a link that is not a web page is not opened')
  check(context.pages().length === 1 && p.url() === `${BASE}/`, `no page opens inside the pane (${context.pages().length} page, ${p.url()})`)
  await browser.close()
} finally {
  child.kill()
}
process.exit(failed === 0 ? 0 : 1)
