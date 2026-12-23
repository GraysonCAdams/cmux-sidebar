// The stdio MCP server each agent starts. It holds no state: every call goes
// to the viewer with who is calling, and the viewer answers.
//
// Who is calling: the agent process is this server's parent (measured for
// Claude Code 2.1.353 and Codex 0.179). Codex names its session in each
// call's _meta (x-codex-turn-metadata.session_id); Claude Code puts it in
// CLAUDE_CODE_SESSION_ID, and the viewer prefers the session its hooks last
// bound to this pid, since /clear starts a new session in the same process.

import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { ensureViewer, post } from './client.ts'
import { TOOL_NAMES, TOOLS } from './tools.ts'
import type { Agent } from './types.ts'

function agentOf(clientName: string | undefined): Agent {
  const n = (clientName ?? '').toLowerCase()
  if (n.includes('codex')) return 'codex'
  if (n.includes('claude')) return 'claude'
  return 'unknown'
}

function sessionFromMeta(meta: Record<string, unknown> | undefined): string | undefined {
  const turn = meta?.['x-codex-turn-metadata'] as Record<string, unknown> | undefined
  const id = turn?.session_id ?? meta?.sessionId ?? meta?.threadId
  return typeof id === 'string' && id !== '' ? id : undefined
}

export async function runMcp(): Promise<void> {
  const server = new Server({ name: 'cmux-attention', version: '2.0.0' }, { capabilities: { tools: {} } })

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS.map(t => ({ ...t })) }))

  server.setRequestHandler(CallToolRequestSchema, async req => {
    const name = req.params.name
    if (!TOOL_NAMES.has(name)) return { content: [{ type: 'text', text: `Unknown tool ${name}.` }], isError: true }
    const agent = agentOf(server.getClientVersion()?.name)
    const meta = req.params._meta as Record<string, unknown> | undefined
    const sessionId = sessionFromMeta(meta) ?? (agent === 'claude' ? process.env.CLAUDE_CODE_SESSION_ID : undefined)
    const identity = { agent, agentPid: process.ppid, ...(sessionId !== undefined ? { sessionId } : {}), cwd: process.cwd() }
    if (!(await ensureViewer())) {
      return { content: [{ type: 'text', text: 'The cmux-attention viewer did not start; see ~/.local/state/cmux-attention/viewer.log.' }], isError: true }
    }
    try {
      const r = await post<{ text: string; isError?: boolean }>('/api/tool', { name, args: req.params.arguments ?? {}, identity }, 60_000)
      return { content: [{ type: 'text', text: r.text }], ...(r.isError === true ? { isError: true } : {}) }
    } catch (e) {
      return { content: [{ type: 'text', text: `cmux-attention: ${(e as Error).message}` }], isError: true }
    }
  })

  await server.connect(new StdioServerTransport())
}
