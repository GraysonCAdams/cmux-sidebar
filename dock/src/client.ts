// How MCP servers and hooks reach the viewer: start it when nothing answers
// on the port, then post with the token.

import { spawn } from 'node:child_process'
import { mkdirSync, openSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BASE_URL, LOG_FILE, readToken } from './config.ts'

const CLI = join(resolve(dirname(fileURLToPath(import.meta.url))), 'cli.ts')

interface Health { pid: number; hasCmuxAccess?: boolean }

async function health(): Promise<Health | null> {
  try {
    const r = await fetch(`${BASE_URL}/api/health`, { signal: AbortSignal.timeout(800) })
    return r.ok ? await r.json() as Health : null
  } catch {
    return null
  }
}

/**
 * Starts the viewer detached when the port is free; the port decides which of several racing starters wins.
 *
 * By default cmux answers only programs in its own terminals, and the detached viewer has left
 * them. cmux gives each terminal a token for that, CMUX_SOCKET_CAPABILITY, which the viewer
 * inherits from the chat that starts it. A viewer started outside cmux has none and could not open
 * the pane, so the first chat that has one replaces it.
 */
export async function ensureViewer(waitMs = 6000): Promise<boolean> {
  const running = await health()
  if (running !== null) {
    if (running.hasCmuxAccess !== false || process.env.CMUX_SOCKET_CAPABILITY === undefined) return true
    try { process.kill(running.pid, 'SIGTERM') } catch { /* it has just ended */ }
    for (let i = 0; i < 20 && await health() !== null; i += 1) await new Promise(r => setTimeout(r, 50))
  }
  mkdirSync(dirname(LOG_FILE), { recursive: true })
  const log = openSync(LOG_FILE, 'a')
  const child = spawn(process.execPath, ['--no-warnings', CLI, 'serve'], { detached: true, stdio: ['ignore', log, log], env: process.env })
  child.unref()
  const until = Date.now() + waitMs
  while (Date.now() < until) {
    await new Promise(r => setTimeout(r, 100))
    if (await health() !== null) return true
  }
  return false
}

export async function post<T>(path: string, body: unknown, timeoutMs = 15_000): Promise<T> {
  const token = readToken()
  if (token === null) throw new Error('no viewer token yet')
  const r = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-ca-token': token },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!r.ok) throw new Error(`viewer answered ${r.status}`)
  return (await r.json()) as T
}
