// endReview hands a chat to `cmux-group.sh reviewed`, stood in for by a script in a throwaway home.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const home = mkdtempSync(join(tmpdir(), 'review-'))
process.env.HOME = home
process.env.CMUX_WORKSPACE_ID = 'the-viewers-own'
const { endReview } = await import('../src/cmux.ts')
const chat = { sessionId: 's1', cwd: '/repo', isIdle: true }

test('endReview does nothing without the hook', async () => {
  await endReview('app-1', chat)
  assert.equal(existsSync(join(home, 'got')), false)
})

test('endReview names the chat, passes its session and leaves the viewer\'s workspace out', async () => {
  mkdirSync(join(home, '.claude/hooks'), { recursive: true })
  const hook = join(home, '.claude/hooks/cmux-group.sh')
  writeFileSync(hook, '#!/bin/sh\n{ echo "$1|$CMUX_GROUP_NAME|${CMUX_WORKSPACE_ID-unset}"; cat; } > "$HOME/got"\n')
  chmodSync(hook, 0o755)
  await endReview('app-1', chat)
  const [head, body] = readFileSync(join(home, 'got'), 'utf8').split('\n')
  assert.equal(head, 'reviewed|app-1|unset')
  assert.deepEqual(JSON.parse(body ?? ''), { session_id: 's1', cwd: '/repo', idle: true })
})
