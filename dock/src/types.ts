export type Agent = 'claude' | 'codex' | 'unknown'
export type PinKind = 'answer' | 'decision'

export interface PinImage {
  /** The path the agent gave. */
  path: string
  /** The kept copy under the state dir's media folder. */
  file: string
  width?: number
  height?: number
}

/** One answer to a decision, tappable in the pane: a tap sends "<ref> <key>" into the chat. */
export interface PinOption {
  /** What the person types to pick it: a, b, c... */
  key: string
  label: string
  detail?: string
  recommended?: boolean
}

/** A web page a card opens. */
export interface Link {
  url: string
  /** The button's words, e.g. "Open email". */
  label?: string
}

/** Why the chat stands out in the sidebar, with what its card in the pane says. */
export interface Highlight {
  reason: string
  /** The pin it was made with: that card carries it, and it ends when the pin is read or cleared. */
  pin?: string
  /** Markdown, for a highlight with no pin. */
  body?: string
  link?: Link
  at: number
}

export interface Pin {
  /** Stored label: D3 for a decision, A1 for an answer. */
  id: string
  label: string
  kind: PinKind
  topic: string
  question: string
  /** Markdown. */
  body: string
  image?: PinImage
  /** A decision's options as the agent passed them; absent when it passed none (the pane then reads them from the body). */
  options?: PinOption[]
  /** The page it is about (an email, a PR, a site); the card gets a button to it. */
  link?: Link
  at: number
  /** The chat's step when it was pinned (see board.ts). */
  step: number
  /** The chat's prompt count when it was pinned. */
  prompt: number
  /** An answer the person read in the chat itself (see isOnScreen): the pane leaves it out. */
  seenAt?: number
}

export type ShowTool = 'image' | 'video' | 'audio' | 'document' | 'html'

export interface Change { title: string; detail?: string; at?: number; url?: string }
export interface Check { name: string; ok: boolean; at?: number; url?: string; step?: string; expected?: string; actual?: string; detail?: string }
export interface SummaryLine { label: string; ok: boolean; passed?: number; total?: number }

export interface MediaFile {
  path: string
  /** Name of the kept copy in the media folder; absent for HTML, which is served from its own folder. */
  file?: string
  note?: string
}

export interface Show {
  n: number
  id: string
  /** n of the first version in this piece of work's history. */
  thread: number
  tool: ShowTool
  /** pdf, markdown or mermaid for a document. */
  format?: string
  title: string
  media: MediaFile
  compare?: MediaFile
  label?: string
  compareLabel?: string
  changes?: Change[]
  changesTitle?: string
  checks?: Check[]
  compareChecks?: Check[]
  summary?: SummaryLine[]
  versions?: MediaFile[]
  url?: string
  pr?: string
  at: number
  /** Cleared from the pane by the person; a later version of its work shows the card again. */
  dismissed?: boolean
  /** The chat's prompt count when it was shown. */
  prompt?: number
}

export interface Chat {
  /** agent:sessionId */
  key: string
  agent: Agent
  sessionId: string
  cwd: string
  agentPid?: number
  workspaceId?: string
  title?: string
  pins: Pin[]
  shows: Show[]
  dseq: number
  aseq: number
  sseq: number
  step: number
  hold: number
  isIdle: boolean
  prompts: number
  highlight?: Highlight
  /** Set once the chat has used pin_item here; until then the sidebar badge is left to any other pin tool. */
  hasPinned: boolean
  /** The card the person last had open in a visible pane, and when. */
  viewed?: { id: string; at: number }
  createdAt: number
  updatedAt: number
  endedAt?: number
}

export type Mode = 'shared' | 'per-chat'

export interface Config {
  mode: Mode
  /** Open the Dock pane by itself when a chat has something to show. */
  autoOpen: boolean
}
