// cmux-attention: Pins and show-your-work v2 for cmux.
//
//   cmux-attention mcp                         stdio MCP server (what both agents launch)
//   cmux-attention serve                       the viewer (started on demand by the above)
//   cmux-attention hook <event> --agent <a>    agent hook: session-start, prompt, step, stop
//   cmux-attention open [chat-key] [--workspace <id|ref>]
//                                              open the pane in the cmux Dock now
//   cmux-attention stop                        stop the viewer (the next call starts it again)
//   cmux-attention mode [shared|per-chat]      print or set the pane mode
//   cmux-attention status                      viewer URL, mode, chats

import { BASE_URL, readConfig } from './config.ts'

const [cmd, ...rest] = process.argv.slice(2)

function flag(name: string): string | undefined {
  const i = rest.indexOf(name)
  return i >= 0 ? rest[i + 1] : undefined
}

async function main(): Promise<void> {
  switch (cmd) {
    case 'mcp': {
      const { runMcp } = await import('./mcp.ts')
      return runMcp()
    }
    case 'serve': {
      const { serve } = await import('./server.ts')
      return serve()
    }
    case 'hook': {
      // Codex may start hooks with a trimmed environment; a viewer moved by
      // CMUX_ATTENTION_* (the end-to-end test does this) is then read from the
      // Codex process itself, before config.ts reads the environment.
      if (flag('--agent') === 'codex' && process.env.CMUX_ATTENTION_PORT === undefined) {
        const { agentAbove, envOf } = await import('./cmux.ts')
        const agent = await agentAbove(process.ppid)
        if (agent !== null) {
          for (const name of ['CMUX_ATTENTION_PORT', 'CMUX_ATTENTION_STATE_DIR', 'CMUX_ATTENTION_CONFIG']) {
            const v = await envOf(agent.pid, name)
            if (v !== null) process.env[name] = v
          }
        }
      }
      const { runHook } = await import('./hook.ts')
      return runHook(rest[0] ?? '', flag('--agent') ?? 'unknown')
    }
    case 'open': {
      const { ensureViewer, post } = await import('./client.ts')
      await ensureViewer()
      const chat = rest[0] !== undefined && !rest[0].startsWith('--') ? rest[0] : ''
      const r = await post<{ note: string }>('/api/open', { chat, workspace: flag('--workspace') ?? '' })
      console.log(r.note)
      return
    }
    case 'stop': {
      try {
        // Asked for, not read from viewer.pid: after a crash or a restart of the Mac that number can be another program's.
        const { pid } = (await (await fetch(`${BASE_URL}/api/health`, { signal: AbortSignal.timeout(2000) })).json()) as { pid: number }
        process.kill(pid, 'SIGTERM')
        console.log(`stopped viewer ${pid}`)
      } catch {
        console.log('no viewer running')
      }
      return
    }
    case 'mode': {
      const { ensureViewer, post } = await import('./client.ts')
      const want = rest[0]
      if (want === undefined) {
        console.log(readConfig().mode)
        return
      }
      if (want !== 'shared' && want !== 'per-chat') throw new Error('mode is shared or per-chat')
      await ensureViewer()
      console.log((await post<{ mode: string }>('/api/config', { mode: want })).mode)
      return
    }
    case 'status': {
      const { ensureViewer } = await import('./client.ts')
      const up = await ensureViewer()
      if (!up) {
        console.log('viewer: not running')
        process.exitCode = 1
        return
      }
      const s = (await (await fetch(`${BASE_URL}/api/state`)).json()) as { config: unknown; chats: { key: string; title: string; pins: unknown[]; shows: unknown[] }[] }
      console.log(`viewer: ${BASE_URL}  config: ${JSON.stringify(s.config)}`)
      for (const c of s.chats) console.log(`  ${c.key}  "${c.title}"  pins=${c.pins.length} shows=${c.shows.length}`)
      return
    }
    default:
      console.error('usage: cmux-attention mcp | serve | hook <event> --agent <claude|codex> | open [chat] [--workspace <id>] | mode [shared|per-chat] | status | stop')
      process.exitCode = 2
  }
}

main().catch(e => {
  console.error(`cmux-attention: ${(e as Error).message}`)
  process.exitCode = 1
})
