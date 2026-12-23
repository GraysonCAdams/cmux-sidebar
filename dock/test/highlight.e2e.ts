// A highlighted chat's card in the pane says what it is about and opens its page, and nothing of it
// is left once it is dealt with. Runs a private viewer on its own port and state, so it never
// touches the live one: node test/highlight.e2e.ts [screenshot folder]

import { spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { webkit } from 'playwright-core'

const STATE = mkdtempSync(join(tmpdir(), 'ca-highlight-'))
const SHOTS = process.argv[2]
const PORT = '47397'
const BASE = `http://127.0.0.1:${PORT}`
const LOG = join(STATE, 'opened')
const SHOW = join(STATE, 'show-url')
writeFileSync(SHOW, `#!/bin/sh\necho "$1" >> "${LOG}"\n`)
chmodSync(SHOW, 0o755)
const env = { ...process.env, CMUX_ATTENTION_STATE_DIR: STATE, CMUX_ATTENTION_PORT: PORT, CMUX_ATTENTION_CONFIG: join(STATE, 'config.json'), CMUX_ATTENTION_AUTOOPEN: '0', CMUX_ATTENTION_SHOW_URL: SHOW, CMUX_QUIET: '1' }
const child = spawn(process.execPath, ['--no-warnings', join(import.meta.dirname, '..', 'src', 'cli.ts'), 'serve'], { env, stdio: 'ignore' })

let failed = 0
const check = (ok: boolean, what: string): void => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed += 1 }
const opened = (): string[] => (existsSync(LOG) ? readFileSync(LOG, 'utf8').trim().split('\n') : [])

async function tool(session: string, name: string, args: Record<string, unknown>): Promise<{ text: string; isError?: boolean }> {
  const token = readFileSync(join(STATE, 'token'), 'utf8').trim()
  const r = await fetch(`${BASE}/api/tool`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ca-token': token },
    body: JSON.stringify({ name, args, identity: { agent: 'codex', sessionId: session, cwd: `/tmp/${session}` } }) })
  return await r.json() as { text: string; isError?: boolean }
}

try {
  for (let i = 0; i < 50; i += 1) { try { if ((await fetch(`${BASE}/api/health`)).ok) break } catch { /* not up */ } await new Promise(r => setTimeout(r, 100)) }
  await tool('mail', 'pin_item', { kind: 'answer', topic: 'Filing fee', question: 'What does filing cost?', body: 'The filing fee is $350.' })
  await tool('mail', 'pin_item', { kind: 'answer', topic: "Attorney's reply", question: 'New email from the attorney, 1:46 PM', highlight: 'New email from the attorney',
    body: "**The updated risk assessment arrives by Thursday.** They'll finish the remaining checks first, and the application stays on hold until you approve it.\n\nNo reply needed.", url: 'https://example.com/mail/1', url_label: 'Open email' })
  await tool('build', 'highlight_chat', { reason: 'Build is ready to test', body: 'Version 42 is on the test phone. **Try the new sign-in screen**, then tell the chat if anything looks off.', url: 'https://example.com/build/42', url_label: 'Open build' })
  const browser = await webkit.launch({ headless: true })
  const p = await browser.newPage({ viewport: { width: 520, height: 760 }, deviceScaleFactor: 2, colorScheme: 'dark' })
  await p.goto(BASE)
  await p.waitForSelector('main > *')
  const text = (): Promise<string> => p.locator('main').innerText()
  const has = async (s: string): Promise<boolean> => (await text()).includes(s)
  const shot = async (name: string): Promise<void> => { if (SHOTS) await p.screenshot({ path: join(SHOTS, `${name}.png`) }) }
  await shot('open')
  check(await p.locator('article').count() === 3, `each highlight is one card, not a line beside its card (${await p.locator('article').count()} cards)`)
  check((await text()).split('New email from the attorney').length === 2, 'the reason is said once')
  check(await has('Version 42 is on the test phone.'), 'a highlight made without a pin shows its text')
  for (const [name, url] of [['Open email', 'https://example.com/mail/1'], ['Open build', 'https://example.com/build/42']] as const) {
    const a = p.getByText(name, { exact: true })
    if (await a.count() === 1) await a.click()
    await p.waitForTimeout(400)
    check(opened().at(-1) === url, `${name} opens its page in the browser (${opened().at(-1)})`)
  }
  await tool('mail', 'clear_items', { ids: ['A2'], reason: 'acked' })
  await p.waitForTimeout(400)
  await shot('cleared')
  check(await has('Filing fee') && !(await has('New email')), 'clearing the pin leaves nothing of its highlight, and the chat stays listed')
  const dismiss = p.getByText('Dismiss', { exact: true })
  const hadDismiss = await dismiss.count() === 1
  if (hadDismiss) await dismiss.click()
  await p.waitForTimeout(400)
  check(hadDismiss && !(await has('Build is ready')), 'Dismiss takes a highlight off')
  const bare = await tool('bare', 'highlight_chat', { reason: 'Needs you' })
  await p.waitForTimeout(400)
  check(/`body`/.test(bare.text), 'a highlight with no text asks the agent for it')
  check(await p.getByText('Go to chat', { exact: true }).count() === 1, 'and its card still leads to the chat')
  const bad = await tool('bare', 'highlight_chat', { reason: 'x', body: 'y', url: 'file:///etc/hosts' })
  check(bad.isError === true, 'a link that is not a web page is refused')
  await browser.close()
} finally {
  child.kill()
}
process.exit(failed === 0 ? 0 : 1)
