// The Dock holds one pane tab: WebKit allows 6 connections to a host and each tab's live updates
// take one, so a few extra tabs leave the pane unable to load or send a tap. Runs a private viewer
// against a stand-in cmux, so it touches neither the live pane nor the real Dock:
// node test/dock.e2e.ts

import { spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const STATE = mkdtempSync(join(tmpdir(), 'ca-dock-'))
const PORT = '47398'
const BASE = `http://127.0.0.1:${PORT}`
const TABS = join(STATE, 'tabs.json')
const SILENT = join(STATE, 'silent')
const CMUX = join(STATE, 'cmux')
interface Tab { ref: string; url: string; selected_in_pane: boolean }
const tabs = (): Tab[] => JSON.parse(readFileSync(TABS, 'utf8')) as Tab[]
const setTabs = (n: number, selected: number): void => writeFileSync(TABS, JSON.stringify(Array.from({ length: n }, (_, i) => ({ ref: `surface:${i + 1}`, url: `${BASE}/?tab=${i + 1}`, selected_in_pane: i + 1 === selected }))))

// Like cmux 0.65: `tree` fails while cmux is busy, and `close-surface` refuses a surface given
// without its window or workspace.
writeFileSync(CMUX, `#!${process.execPath}
const fs = require('node:fs')
const a = process.argv.slice(2), arg = n => a[a.indexOf(n) + 1]
const tabs = JSON.parse(fs.readFileSync(${JSON.stringify(TABS)}, 'utf8'))
const save = t => fs.writeFileSync(${JSON.stringify(TABS)}, JSON.stringify(t))
if (a[0] === 'browser') console.log('{"enabled":true}')
if (a[0] === 'tree') {
  if (fs.existsSync(${JSON.stringify(SILENT)})) process.exit(1)
  console.log(JSON.stringify({ windows: [{ id: 'W', ref: 'window:1', workspaces: [{ id: 'WS', ref: 'workspace:1', panes: [{ ref: 'pane:1', surfaces: tabs.map(t => ({ id: t.ref, type: 'browser', ...t })) }] }] }] }))
}
if (a[0] === 'new-surface') { save([...tabs, { ref: 'surface:' + (tabs.length + 101), url: arg('--url'), selected_in_pane: false }]); console.log('{"dock_surface_id":"D"}') }
if (a[0] === 'close-surface') {
  if (!a.includes('--window') && !a.includes('--workspace')) { console.error('Error: close-surface requires --workspace or --window with explicit --surface'); process.exit(1) }
  save(tabs.filter(t => t.ref !== arg('--surface')))
}
`)
chmodSync(CMUX, 0o755)
setTabs(3, 2)

const env = { ...process.env, CMUX_ATTENTION_STATE_DIR: STATE, CMUX_ATTENTION_PORT: PORT, CMUX_ATTENTION_CONFIG: join(STATE, 'config.json'), CMUX_ATTENTION_CMUX_BIN: CMUX, CMUX_ATTENTION_AUTOOPEN: '1' }
const child = spawn(process.execPath, ['--no-warnings', join(import.meta.dirname, '..', 'src', 'cli.ts'), 'serve'], { env, stdio: 'ignore' })

let failed = 0
const check = (ok: boolean, what: string): void => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed += 1 }
const refs = (): string => tabs().map(t => t.ref).join(' ')
const wait = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms))
async function post(path: string, body: unknown): Promise<Record<string, unknown>> {
  const token = readFileSync(join(STATE, 'token'), 'utf8').trim()
  const r = await fetch(`${BASE}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ca-token': token }, body: JSON.stringify(body) })
  return await r.json() as Record<string, unknown>
}
const open = (): Promise<Record<string, unknown>> => post('/api/open', { chat: 'codex:mail', workspace: 'WS' })

try {
  for (let i = 0; i < 50; i += 1) { try { if ((await fetch(`${BASE}/api/health`)).ok) break } catch { /* not up */ } await wait(100) }
  await post('/api/tool', { name: 'pin_item', args: { kind: 'answer', topic: 'Fee', question: 'Cost?', body: 'It is $350.' }, identity: { agent: 'codex', sessionId: 'mail', cwd: '/tmp/mail' } })
  await wait(1000)
  check(refs() === 'surface:2', `starting closes the extra tabs and keeps the one on show (${refs()})`)

  setTabs(1, 1)
  writeFileSync(SILENT, '')
  await open()
  rmSync(SILENT)
  check(refs() === 'surface:1', `no answer from cmux opens no second tab (${refs()})`)

  setTabs(3, 3)
  await open()
  await wait(300)
  check(refs() === 'surface:3', `extra tabs are closed the next time the pane is wanted (${refs()})`)

  setTabs(0, 0)
  await open()
  check(tabs().length === 1, `with no tab, one opens (${tabs().length})`)
} finally {
  child.kill()
  if (existsSync(STATE)) rmSync(STATE, { recursive: true, force: true })
}
process.exit(failed === 0 ? 0 : 1)
