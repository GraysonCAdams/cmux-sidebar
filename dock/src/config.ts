// Where state lives and how the viewer is reached. Every value can be moved
// by an environment variable, which the end-to-end test uses to run a second,
// isolated viewer beside the real one.

import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import type { Config, Mode } from './types.ts'

const env = process.env

export const STATE_DIR = env.CMUX_ATTENTION_STATE_DIR ?? join(homedir(), '.local/state/cmux-attention')
export const CHATS_DIR = join(STATE_DIR, 'chats')
export const MEDIA_DIR = join(STATE_DIR, 'media')
export const CONFIG_FILE = env.CMUX_ATTENTION_CONFIG ?? join(homedir(), '.config/cmux-attention/config.json')
export const PORT = Number(env.CMUX_ATTENTION_PORT ?? 47380)
export const HOST = '127.0.0.1'
export const BASE_URL = `http://${HOST}:${PORT}`
export const LOG_FILE = join(STATE_DIR, 'viewer.log')
/** One line per answer clicked in the pane: how the pointer came to it. */
export const CLICKS_FILE = join(STATE_DIR, 'clicks.jsonl')
/** The viewer's shared secret for requests that change state (see server.ts). */
export const TOKEN_FILE = join(STATE_DIR, 'token')

export function readToken(): string | null {
  try {
    return readFileSync(TOKEN_FILE, 'utf8').trim()
  } catch {
    return null
  }
}

export const DEFAULT_CONFIG: Config = { mode: 'shared', autoOpen: true }

function isMode(v: unknown): v is Mode {
  return v === 'shared' || v === 'per-chat'
}

/** The config file, then CMUX_ATTENTION_MODE and CMUX_ATTENTION_AUTOOPEN on top. */
export function readConfig(): Config {
  let file: Partial<Config> = {}
  try {
    file = JSON.parse(readFileSync(CONFIG_FILE, 'utf8')) as Partial<Config>
  } catch {
    // No file yet: defaults.
  }
  const mode = isMode(env.CMUX_ATTENTION_MODE) ? env.CMUX_ATTENTION_MODE : isMode(file.mode) ? file.mode : DEFAULT_CONFIG.mode
  const autoEnv = env.CMUX_ATTENTION_AUTOOPEN
  const autoOpen = autoEnv !== undefined ? autoEnv !== '0' : typeof file.autoOpen === 'boolean' ? file.autoOpen : DEFAULT_CONFIG.autoOpen
  return { mode, autoOpen }
}

export function writeConfig(patch: Partial<Config>): Config {
  let file: Partial<Config> = {}
  try {
    file = JSON.parse(readFileSync(CONFIG_FILE, 'utf8')) as Partial<Config>
  } catch {
    // Start a new file.
  }
  const next = { ...DEFAULT_CONFIG, ...file, ...patch }
  writeAtomic(CONFIG_FILE, JSON.stringify(next, null, 2) + '\n')
  return readConfig()
}

export function writeAtomic(path: string, data: string): void {
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.${process.pid}.tmp`
  writeFileSync(tmp, data)
  renameSync(tmp, path)
}
