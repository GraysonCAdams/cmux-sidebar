// A click on an option right after the pointer reached it asks first; any other one sends at once.
// Runs a private viewer on its own port and state: node test/clicks.e2e.ts [screenshot folder]

import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { webkit } from 'playwright-core'

const STATE = mkdtempSync(join(tmpdir(), 'ca-clicks-'))
const PORT = '47398'
const BASE = `http://127.0.0.1:${PORT}`
const env = { ...process.env, CMUX_ATTENTION_STATE_DIR: STATE, CMUX_ATTENTION_PORT: PORT, CMUX_ATTENTION_CONFIG: join(STATE, 'config.json'), CMUX_ATTENTION_AUTOOPEN: '0', CMUX_QUIET: '1' }
const child = spawn(process.execPath, ['--no-warnings', join(import.meta.dirname, '..', 'src', 'cli.ts'), 'serve'], { env, stdio: 'ignore' })

let failed = 0
const check = (ok: boolean, what: string): void => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed += 1 }

async function decide(topic: string): Promise<void> {
  const token = readFileSync(join(STATE, 'token'), 'utf8').trim()
  await fetch(`${BASE}/api/tool`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ca-token': token },
    body: JSON.stringify({ name: 'pin_item', identity: { agent: 'codex', sessionId: topic, cwd: '/tmp/clicks' },
      args: { kind: 'decision', topic, question: 'Which one?', body: 'Pick one.', options: [{ key: 'a', label: 'First', recommended: true }, { key: 'b', label: 'Second' }] } }) })
}

try {
  for (let i = 0; i < 50; i += 1) { try { if ((await fetch(`${BASE}/api/health`)).ok) break } catch { /* not up */ } await new Promise(r => setTimeout(r, 100)) }
  await decide('Playlist cover')
  const browser = await webkit.launch({ headless: true })
  const p = await browser.newPage({ viewport: { width: 380, height: 420 }, deviceScaleFactor: 2, colorScheme: 'dark' })
  const sent: { text: string; trace: Record<string, any> }[] = []
  await p.route('**/api/say', r => { sent.push(r.request().postDataJSON()); return r.fulfill({ json: { ok: true, sent: 'x' } }) })
  await p.goto(BASE)
  const row = p.locator('.option', { hasText: 'Second' })
  const ask = p.locator('.option-check')
  await row.waitFor()
  const box = (await row.boundingBox())!
  /** Goes to the row, rests `ms`, and clicks. */
  const click = async (ms: number): Promise<void> => {
    await p.mouse.move(box.x + 40, box.y - 70)
    await p.waitForTimeout(100)
    await p.mouse.move(box.x + 60, box.y + 12, { steps: 4 })
    await p.waitForTimeout(ms)
    await p.mouse.down(); await p.waitForTimeout(80); await p.mouse.up()
  }

  await click(40)
  await ask.waitFor({ timeout: 1000 }).catch(() => undefined)
  check(await ask.count() === 1 && sent.length === 0, 'a click right after the pointer arrived asks, and sends nothing')
  if (process.argv[2]) { await p.waitForTimeout(500); await p.screenshot({ path: join(process.argv[2], 'slip.png') }) }
  await ask.getByText('No, go back').click()
  check(await row.count() === 1 && await ask.count() === 0 && sent.length === 0, 'No puts the option back, still nothing sent')

  await click(40)
  const yes = ask.getByText('Yes, send it')
  check(await yes.isDisabled(), 'the second half of a double click cannot say Yes')
  await p.waitForTimeout(450)
  await yes.click()
  await p.waitForTimeout(100)
  check(sent.length === 1 && sent[0]?.text === 'b' && sent[0].trace.asked === true, `Yes sends the option (${sent[0]?.text})`)

  await decide('Weekly summary')
  await row.waitFor()
  await click(400)
  await p.waitForTimeout(100)
  const t = sent[1]?.trace ?? {}
  check(sent.length === 2 && sent[1]?.text === 'b' && await ask.count() === 0, 'a click after resting on the option sends at once')
  check(t.rested >= 380 && t.rested < 1500 && t.held >= 70 && t.path?.length > 1, `with how it was made (rested ${t.rested} ms, held ${t.held} ms)`)

  await decide('Timer sound')
  await row.waitFor()
  await p.mouse.move(5, 5)
  await row.focus()
  await p.keyboard.press('Enter')
  await p.waitForTimeout(100)
  check(sent.length === 3 && sent[2]?.trace.by === 'keyboard', 'the keyboard is never asked')
  await browser.close()
} finally { child.kill() }
process.exit(failed === 0 ? 0 : 1)
