// The reply field keeps its focus, caret and text while updates from other
// chats redraw the pane. Runs a private viewer on its own port and state, so
// it never touches the live one: node test/focus.e2e.ts

import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { webkit } from 'playwright-core'

const STATE = mkdtempSync(join(tmpdir(), 'ca-focus-'))
const PORT = '47394'
const BASE = `http://127.0.0.1:${PORT}`
const env = { ...process.env, CMUX_ATTENTION_STATE_DIR: STATE, CMUX_ATTENTION_PORT: PORT, CMUX_ATTENTION_CONFIG: join(STATE, 'config.json'), CMUX_ATTENTION_AUTOOPEN: '0', CMUX_QUIET: '1' }
const child = spawn(process.execPath, ['--no-warnings', join(import.meta.dirname, '..', 'src', 'cli.ts'), 'serve'], { env, stdio: 'ignore' })

let failed = 0
const check = (ok: boolean, what: string): void => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed += 1 }

async function tool(session: string, name: string, args: Record<string, unknown>): Promise<void> {
  const token = readFileSync(join(STATE, 'token'), 'utf8').trim()
  await fetch(`${BASE}/api/tool`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ca-token': token },
    body: JSON.stringify({ name, args, identity: { agent: 'codex', sessionId: session, cwd: '/tmp' } }) })
}

try {
  for (let i = 0; i < 50; i += 1) { try { if ((await fetch(`${BASE}/api/health`)).ok) break } catch { /* not up */ } await new Promise(r => setTimeout(r, 100)) }
  await tool('chat-a', 'pin_item', { kind: 'decision', topic: 'focus test', question: 'Pick one?', body: 'a or b', options: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }] })
  const browser = await webkit.launch({ headless: true })
  const p = await browser.newPage({ viewport: { width: 520, height: 900 } })
  await p.goto(BASE)
  await p.waitForSelector('.option-other')
  const field = p.locator('.option-other').first()
  await field.click()
  await p.keyboard.type('hello wor')

  // Another chat pins something: an update that redraws the whole list.
  await tool('chat-b', 'pin_item', { kind: 'answer', topic: 'other chat', question: 'q', body: 'b' })
  await p.waitForFunction(() => document.body.innerText.includes('other chat'))
  await p.keyboard.type('ld')
  const after = await p.evaluate(() => ({ focused: (document.activeElement as HTMLElement | null)?.className, value: (document.querySelector('.option-other') as HTMLInputElement).value }))
  check(after.focused === 'option-other', `focus stays in the reply field through another chat's update (focused: ${after.focused})`)
  check(after.value === 'hello world', `typing carries on where it was (value: "${after.value}")`)

  // The same chat's pin changes, which rebuilds the card itself.
  await tool('chat-a', 'highlight_chat', { reason: 'rebuild me' })
  await p.waitForFunction(() => document.body.innerText.includes('rebuild me'))
  await p.keyboard.type('!')
  const rebuilt = await p.evaluate(() => ({ focused: (document.activeElement as HTMLElement | null)?.className, value: (document.querySelector('.option-other') as HTMLInputElement).value }))
  check(rebuilt.focused === 'option-other' && rebuilt.value === 'hello world!', `text and focus survive the card's own chat updating (value: "${rebuilt.value}")`)
  // Switching chats can reload the Dock pane: the draft comes back.
  await p.reload()
  await p.waitForSelector('.option-other')
  const reloaded = await p.locator('.option-other').first().inputValue()
  check(reloaded === 'hello world!', `the draft survives a reload of the pane (value: "${reloaded}")`)
  // Answers' Clear all acks every answer in view, across chats; the decision stays.
  await tool('chat-a', 'pin_item', { kind: 'answer', topic: 'answer from a', question: 'q', body: 'b' })
  await p.waitForFunction(() => document.body.innerText.includes('answer from a'))
  await p.locator('.section-head.answers .head-btn').click()
  await p.waitForTimeout(800)
  const st = await (await fetch(`${BASE}/api/state`)).json() as { chats: { pins: { kind: string }[] }[] }
  const kinds = st.chats.flatMap(c => c.pins.map(x => x.kind))
  check(!kinds.includes('answer') && kinds.includes('decision'), `answers' Clear all acks both chats' answers and keeps the decision (left: ${kinds.join(',')})`)
  // A card shown after a pin with the same image: the pin links to it instead of drawing it twice.
  const png = join(STATE, 'dup.png')
  writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'))
  await tool('chat-c', 'pin_item', { kind: 'answer', topic: 'dup answer', question: 'q', body: 'b', image: png })
  await tool('chat-c', 'show_image', { path: png, title: 'dup image' })
  await p.waitForFunction(() => document.body.innerText.includes('dup answer') && document.body.innerText.includes('dup image'))
  const dupCard = p.locator('article.answer', { hasText: 'dup answer' })
  if (!(await dupCard.getAttribute('class'))?.includes('is-open')) await dupCard.locator('.card-head').click()
  check(await dupCard.locator('.shown-link').count() === 1 && await dupCard.locator('img').count() === 0, 'a pin whose image is shown links to the shown card instead of repeating it')
  await p.locator('article.shown', { hasText: 'dup image' }).getByRole('button', { name: 'Clear', exact: true }).click()
  await p.waitForTimeout(800)
  check(await dupCard.locator('img').count() === 1, 'once the shown card is cleared, the pin draws its image again')
  await browser.close()
} finally {
  child.kill('SIGTERM')
}
process.exit(failed === 0 ? 0 : 1)
