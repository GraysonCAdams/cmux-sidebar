// `cmux-attention hook <event> --agent claude|codex`: the agent hooks.
//
//   session-start  SessionStart      binds the chat to its process and workspace
//   prompt         UserPromptSubmit  starts a turn; prints the open-items note
//   step           PostToolUse       one tool call later: older items fall "behind"
//   stop           Stop              the turn ended: open decisions now wait
//
// The payload (stdin JSON) carries session_id in both agents. The prompt
// note goes back as hookSpecificOutput.additionalContext, which Claude Code
// and Codex both read from UserPromptSubmit. Never blocks the agent: any
// failure prints nothing and exits 0.

import { readFileSync } from 'node:fs'
import { ensureViewer, post } from './client.ts'

const EVENTS: Record<string, string> = { 'session-start': 'SessionStart', prompt: 'UserPromptSubmit', step: 'PostToolUse', stop: 'Stop' }

export async function runHook(event: string, agent: string): Promise<void> {
  if (!(event in EVENTS)) return
  let payload: Record<string, unknown> = {}
  try {
    payload = JSON.parse(readFileSync(0, 'utf8') || '{}') as Record<string, unknown>
  } catch {
    return
  }
  // Steps and stops only matter to a running viewer; never start one for them.
  const isHot = event === 'step' || event === 'stop'
  if (!isHot && !(await ensureViewer(4000))) return
  try {
    const r = await post<{ context?: string }>('/api/hook', { event, agent, hookPid: process.ppid, payload }, isHot ? 1500 : 8000)
    if (event === 'prompt' && r.context !== undefined) {
      process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: r.context } }))
    }
  } catch {
    // The viewer is down or slow: the agent goes on without the note.
  }
}
