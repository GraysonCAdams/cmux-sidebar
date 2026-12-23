// What the pane does with nothing but cmux and cmux-sidebar on the machine: the row's badge goes
// through `cmux-sidebar note`, and a viewer started outside cmux gives way to one a chat can start
// with cmux's token. A private viewer on port 47392, in a throwaway home.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const home = mkdtempSync(join(tmpdir(), 'standalone-'))
Object.assign(process.env, { HOME: home, CMUX_ATTENTION_PORT: '47392', CMUX_ATTENTION_STATE_DIR: join(home, 'state'), CMUX_ATTENTION_CONFIG: join(home, 'config.json'), CMUX_ATTENTION_CMUX_BIN: '/usr/bin/true' })
delete process.env.CMUX_SOCKET_CAPABILITY
const { publishSidebar } = await import('../src/cmux.ts')
const { ensureViewer } = await import('../src/client.ts')

const bin = join(home, '.local/bin')
const script = (name: string): void => {
  mkdirSync(bin, { recursive: true })
  writeFileSync(join(bin, name), `#!/bin/sh\nfor a in "$@"; do printf '[%s]' "$a"; done > "${home}/${name}.got"\n`)
  chmodSync(join(bin, name), 0o755)
}
const got = (name: string): string => readFileSync(join(home, `${name}.got`), 'utf8')
const health = async (): Promise<{ pid: number; hasCmuxAccess: boolean }> => await (await fetch('http://127.0.0.1:47392/api/health')).json() as { pid: number; hasCmuxAccess: boolean }

test('open decisions and a highlight become notes on the row, and none removes them', async () => {
  await publishSidebar('W1', 1, 'x') // nothing installed: nothing happens
  script('cmux-sidebar')
  await publishSidebar('W1', 2, 'ready to test')
  assert.equal(got('cmux-sidebar'), '[note][W1][decisions][2][highlight][ready to test]')
  await publishSidebar('W1', 0, '')
  assert.equal(got('cmux-sidebar'), '[note][W1][decisions][][highlight][]')
})

test("a cmux-sidebar-decisions of the person's own is used instead", async () => {
  script('cmux-sidebar')
  script('cmux-sidebar-decisions')
  writeFileSync(join(home, 'cmux-sidebar.got'), '')
  await publishSidebar('W1', 3, '')
  assert.equal(got('cmux-sidebar-decisions'), '[3][]')
  assert.equal(got('cmux-sidebar'), '')
})

test('a viewer without access to cmux is replaced by the first chat that has it, and only then', async () => {
  try {
    assert.equal(await ensureViewer(), true)
    const outside = await health()
    assert.equal(outside.hasCmuxAccess, false)
    await ensureViewer()
    assert.equal((await health()).pid, outside.pid, 'a chat without the token leaves it')
    process.env.CMUX_SOCKET_CAPABILITY = 'token'
    assert.equal(await ensureViewer(), true)
    const inside = await health()
    assert.notEqual(inside.pid, outside.pid)
    assert.equal(inside.hasCmuxAccess, true)
    delete process.env.CMUX_SOCKET_CAPABILITY
    await ensureViewer()
    assert.equal((await health()).pid, inside.pid, 'and a later one without it leaves the new one')
  } finally {
    process.kill((await health()).pid)
  }
})
