// The rules for one chat's board, apart from any I/O: what a pin, a clear, a
// prompt, a tool step and the end of a turn do to the items, when the pane is
// worth showing, and the notes handed to the agent beside a prompt.
//
// Ported from claude-pinned-answers (hooks/board.ts, hooks/register.tsx),
// where the Claude Code engine counted model requests. Here the agent's hooks
// count instead: every PostToolUse is one step, a prompt is one step plus a
// hold, Stop ends the turn. pin_item is itself a tool call, so its own
// PostToolUse takes the step to S+1 (the reply text after it is still the
// latest thing on screen); only a further tool call reaches S+2, by which time
// more output sits below the item and it is "behind".
//
// A prompt from the person acks nothing by itself: an item stays open until
// the agent clears it or the person acks it in the pane.

import type { Chat, Highlight, Link, Pin, PinKind, Show } from './types.ts'

export const STALE_PROMPTS = 3

export function emptyChat(key: string, fields: Partial<Chat> = {}): Chat {
  const now = Date.now()
  return {
    key,
    agent: 'unknown',
    sessionId: '',
    cwd: '',
    pins: [],
    shows: [],
    dseq: 0,
    aseq: 0,
    sseq: 0,
    step: 0,
    hold: 0,
    isIdle: true,
    prompts: 0,
    hasPinned: false,
    createdAt: now,
    updatedAt: now,
    ...fields,
  }
}

/** A decision shows as a backtick and its number (`` `3 ``), an answer as its label (A1). */
export function labelOf(p: Pin): string {
  const n = /^D(\d+)$/.exec(p.label)?.[1]
  return n === undefined ? p.label : `\`${n}`
}

/** How a prompt names the item: `` `3 `` for a decision, `#A1` for an answer. */
export function refOf(p: Pin): string {
  const label = labelOf(p)
  return label.startsWith('`') ? label : `#${label}`
}

/** True when `ref` names this item: stored label (D3), shown label (`3), with or without #, case ignored. */
export function isNamed(p: Pin, ref: string): boolean {
  const r = ref.trim().replace(/^#/, '').toUpperCase()
  if (r === '') return false
  return [p.id, p.label, labelOf(p)].some(name => name.toUpperCase() === r)
}

export type NewPin = { kind: PinKind; topic: string; question: string; body: string; image?: Pin['image']; options?: Pin['options']; link?: Pin['link'] }

/** Adds an item in the current step under the next D or A label, dropping the items it supersedes. */
export function addPin(c: Chat, pin: NewPin, supersedes: readonly string[] = [], at = Date.now()): Chat {
  const isDecision = pin.kind === 'decision'
  const dseq = c.dseq + (isDecision ? 1 : 0)
  const aseq = c.aseq + (isDecision ? 0 : 1)
  const label = isDecision ? `D${dseq}` : `A${aseq}`
  const added: Pin = { ...pin, id: label, label, at, step: c.step, prompt: c.prompts }
  const kept = c.pins.filter(p => !supersedes.some(ref => isNamed(p, ref)))
  return withoutStaleHighlight({ ...c, dseq, aseq, pins: [...kept, added], hasPinned: true, updatedAt: at })
}

/** Drops items by label or id (acked, resolved or superseded). */
export function removePins(c: Chat, refs: readonly string[]): Chat {
  return withoutStaleHighlight({ ...c, pins: c.pins.filter(p => !refs.some(ref => isNamed(p, ref))), updatedAt: Date.now() })
}

/**
 * The person sent a prompt: their message is new output below every item, and
 * the pane is held back for two steps while the agent clears what the prompt
 * dealt with. The chat's highlight goes too: they are here.
 */
export function startTurn(c: Chat): Chat {
  const { highlight: _, ...rest } = c
  const step = c.step + 1
  return { ...rest, step, hold: step + 2, isIdle: false, prompts: c.prompts + 1, updatedAt: Date.now() }
}

/** One tool call finished within the turn. */
export function startStep(c: Chat): Chat {
  return { ...c, step: c.step + 1 }
}

/** The turn ended: the hold lifts and an open decision now waits on the person. */
export function endTurn(c: Chat): Chat {
  return { ...c, hold: Math.min(c.hold, c.step), isIdle: true, updatedAt: Date.now() }
}

export function setHighlight(c: Chat, reason: string, more: Pick<Highlight, 'pin' | 'body' | 'link'> = {}, at = Date.now()): Chat {
  const { highlight: _, ...rest } = c
  return reason === '' ? rest : { ...rest, highlight: { reason, ...more, at }, updatedAt: at }
}

/** Drops a highlight whose pin is no longer listed: cleared, superseded, or already read when it was set. */
function withoutStaleHighlight(c: Chat): Chat {
  const pin = c.highlight?.pin
  return pin === undefined || c.pins.some(p => p.id === pin && p.seenAt === undefined) ? c : setHighlight(c, '')
}

/** A link from a tool call: none given is undefined, and one that is not a web page is null. */
export function linkOf(url: string, label: string): Link | null | undefined {
  if (url === '') return undefined
  const protocol = URL.canParse(url) ? new URL(url).protocol : ''
  return protocol === 'https:' || protocol === 'http:' ? { url, ...(label !== '' ? { label } : {}) } : null
}

/** True once more output follows the item than the reply it was pinned with. */
export function isBehind(c: Chat, p: Pin): boolean {
  return c.step - p.step >= 2
}

/** How many of the person's prompts have come since the item was pinned. */
export function ageOf(c: Chat, p: Pin): number {
  return c.prompts - p.prompt
}

/**
 * The pane is worth showing while some open item is behind later output (an
 * answer already read in the chat does not count), or while the chat is idle
 * with a decision open. A prompt's hold only keeps a
 * closed pane from opening.
 */
export function isPaneWanted(c: Chat, isOpen = false): boolean {
  const isWaiting = c.isIdle && c.pins.some(p => p.kind === 'decision')
  return (isOpen || c.step >= c.hold) && (isWaiting || c.pins.some(p => isBehind(c, p) && p.seenAt === undefined))
}

/** Decisions first, then answers, each oldest first. */
export function ordered(c: Chat): Pin[] {
  return [...c.pins.filter(p => p.kind === 'decision'), ...c.pins.filter(p => p.kind === 'answer')]
}

export function summary(c: Chat): string {
  const pins = c.pins.length === 0 ? 'Nothing is pinned.' : 'Open: ' + ordered(c).map(p => `${labelOf(p)} (${p.kind}: ${p.topic})`).join(', ')
  const shown = openShows(c)
  return shown.length === 0 ? pins : `${pins} Shown: ${shown.map(s => `${s.id} (${s.title})`).join(', ')}.`
}

export function decisionCount(c: Chat): number {
  return c.pins.filter(p => p.kind === 'decision').length
}

// `2 (a decision) or #A1 (an answer; #D2 still names a decision) in a prompt.
const REF = /(?:#([DA]\d+)|`(\d+))(?![\w`])/gi
export function refsIn(text: string): string[] {
  return [...text.matchAll(REF)].map(m => (m[1] !== undefined ? m[1] : `\`${m[2] ?? ''}`))
}

/** The note under a prompt that names open items, so the reply targets exactly those. */
export function refNote(c: Chat, text: string): string | null {
  const named = refsIn(text)
  const pins = c.pins.filter(p => named.some(ref => isNamed(p, ref)))
  if (pins.length === 0) return null
  const lines = pins.map(p => `- ${refOf(p)} (${p.kind}, "${p.topic}"): ${p.question || p.body.slice(0, 200)}`)
  return ['[pinned items this message names]', ...lines].join('\n')
}

/** Beside every prompt while items are open: each with its age, and the order to clear what is done. */
export function openNote(c: Chat): string | null {
  const shown = openShows(c)
  if (c.pins.length === 0 && shown.length === 0) return null
  const ago = (age: number | undefined, verb: string): string =>
    age === undefined ? verb : age === 0 ? `${verb} in your last reply` : `${verb} ${age} of the user's messages ago`
  const lines = ordered(c).map(p => `- ${labelOf(p)} (${p.kind}, "${p.topic}"), ${ago(ageOf(c, p), 'pinned')}`)
  const shownLines = shown.map(s => `- ${s.id} (shown ${s.tool}, "${s.title}"), ${ago(s.prompt === undefined ? undefined : c.prompts - s.prompt, 'shown')}`)
  return [
    "[cmux-attention: items open in the user's Needs attention pane]",
    ...lines,
    ...shownLines,
    ...(lines.length === 0 ? [] : [
      "Start this reply with clear_items (reason 'acked') on every item this message dealt with. Also clear (reason 'superseded')",
      `every answer that has gone stale: its subject is finished, a later item replaced it, or it is ${STALE_PROMPTS} or more of the user's messages old`,
      'and nothing since has needed it. Keep a decision open only while you are still waiting on the user for it.',
    ]),
    ...(shownLines.length === 0 ? [] : [
      "Clear shown work by its #n with clear_items (reason 'superseded') once it is settled: the user approved or agreed on it,",
      'it shipped, or other work replaced it. Keep what the user still has to look at or decide on.',
    ]),
  ].join('\n')
}

/** The card the person had open in the pane as they sent a prompt naming no item. */
export function viewedNote(p: Pin): string {
  return [
    `[cmux-attention: the user had ${refOf(p)} (${p.kind}, "${p.topic}") open in the Needs attention pane as they sent this]`,
    `Question: ${p.question}`,
    p.body.length > 1500 ? `${p.body.slice(0, 1500)}...` : p.body,
    'If the message reads as a reply to this item, or would be ambiguous in the conversation otherwise, take it as being about this item.',
    'If it plainly concerns something else, ignore this note.',
  ].join('\n')
}

/**
 * Adds a shown file under the next #n. `previous` (#n of an earlier show in
 * this chat) puts it in the same thread, so the pane keeps one card per piece
 * of work with every version under it.
 */
export function addShow(c: Chat, show: Omit<Show, 'n' | 'id' | 'thread' | 'at'>, previous?: string, at = Date.now()): { chat: Chat; show: Show } {
  const n = c.sseq + 1
  const prev = previous === undefined ? undefined : Number(/^#?(\d+)$/.exec(previous.trim())?.[1])
  const parent = prev === undefined || Number.isNaN(prev) ? undefined : c.shows.find(s => s.n === prev)
  const added: Show = { ...show, n, id: `#${n}`, thread: parent?.thread ?? n, at, prompt: c.prompts }
  return { chat: { ...c, sseq: n, shows: [...c.shows, added], updatedAt: at }, show: added }
}

/**
 * How a new show relates to shown work from any chat in the same workspace,
 * since Claude tag-ins are separate chats that each number from #1 and cannot
 * name another chat's card:
 *   repeat   the same bytes were shown there in the last day: keep it quiet
 *   revises  an open card there has the same file name or title but other
 *            bytes: show this once and clear that card (`self` when it is in
 *            the new show's own chat, where it becomes a version instead)
 * `hashOf` returns a show's content hash, or null for one it cannot read.
 */
export function relateShow(
  chats: readonly Chat[], self: string, workspaceId: string | undefined,
  show: Pick<Show, 'title' | 'media'>, hash: string | null,
  hashOf: (chat: Chat, s: Show) => string | null, now = Date.now(),
): { repeat: boolean; revises: { chat: string; n: number; thread: number }[] } {
  const same = chats.filter(c => c.key === self || (workspaceId !== undefined && c.workspaceId === workspaceId))
  const base = (s: Pick<Show, 'media'>) => s.media.path.split('/').pop()?.toLowerCase() ?? ''
  const repeat = hash !== null && same.some(c => c.shows.some(s => now - s.at < 86_400_000 && hashOf(c, s) === hash))
  const revises = repeat ? [] : same.flatMap(c => openShows(c)
    .filter(s => base(s) === base(show) || s.title.trim().toLowerCase() === show.title.trim().toLowerCase())
    .map(s => ({ chat: c.key, n: s.n, thread: s.thread })))
  return { repeat, revises }
}

/** Shown work still in the pane: the newest version of each thread the person has not cleared. */
export function openShows(c: Chat): Show[] {
  const newest = new Map<number, Show>()
  for (const s of c.shows) newest.set(s.thread, s)
  return [...newest.values()].filter(s => s.dismissed !== true).sort((a, b) => a.n - b.n)
}

/**
 * Clears shown work by #n ("#3" or "3"): the whole thread that version belongs
 * to leaves the pane, as the pane's own Clear does. The files stay on disk.
 */
export function dismissShows(c: Chat, refs: readonly string[]): Chat {
  const threads = new Set<number>()
  for (const ref of refs) {
    const n = Number(/^#?(\d+)$/.exec(ref.trim())?.[1])
    const s = Number.isNaN(n) ? undefined : c.shows.find(x => x.n === n)
    if (s !== undefined) threads.add(s.thread)
  }
  if (threads.size === 0) return c
  return { ...c, shows: c.shows.map(s => threads.has(s.thread) ? { ...s, dismissed: true } : s), updatedAt: Date.now() }
}

/** Versions in one thread, oldest first. */
export function threadOf(c: Chat, thread: number): Show[] {
  return c.shows.filter(s => s.thread === thread)
}

// ---- answers the person has already read in the chat

const STOP = new Set(('the and for with that this then than from into your you are was were have has had but not its what when ' +
  'which while will would can could just only more most also over under them they there their our out all any been being does did ' +
  'done about after before like make makes made use used using one two now still each both here').split(' '))

/** The words that carry an answer's meaning: lowercase, no link targets, no short or filler words. */
function wordsOf(s: string): string[] {
  return s.toLowerCase()
    .replace(/\]\([^)]*\)/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[\u2019']/g, '')
    .split(/[^a-z0-9%]+/)
    .filter(w => w.length >= 3 && !STOP.has(w))
}

/**
 * True when the chat's visible screen holds a message that says what the answer says. The chat
 * restates the pinned answer in its own words, so this compares words, not text: some message on
 * screen (a bullet's lines up to the next blank line or bullet) shares at least 6 meaning words
 * with the answer, and those make up at least a quarter of the message's own (measured 2026-12-20:
 * the restated answer scored 13 of 33, the closest unrelated message 4 of 102).
 */
export function isOnScreen(body: string, screen: string): boolean {
  const want = new Set(wordsOf(body))
  if (want.size === 0) return false
  return screen.split(/\n\s*\n|\n(?=\s*[\u2022\u23FA\u25CF])/).some(block => {
    const have = new Set(wordsOf(block))
    let shared = 0
    for (const w of have) if (want.has(w)) shared += 1
    return shared >= 6 && shared / have.size >= 0.25
  })
}

/** Marks answers as read in the chat (see isReadable): the pane stops listing them, and they stay open for the agent. */
export function markSeen(c: Chat, ids: readonly string[], at = Date.now()): Chat {
  return withoutStaleHighlight({ ...c, pins: c.pins.map(p => ids.includes(p.id) ? { ...p, seenAt: at } : p), updatedAt: at })
}

/**
 * May the viewer take this item off the pane because its text is on the person's screen? Only a
 * plain unread answer: what marks the chat orange in the sidebar (a decision, or the item that
 * carries the highlight) stays listed until it is dealt with, even with the chat in view. Nor one
 * pinned in a turn that still runs: its reply is not written yet, and the text on screen is the
 * agent's own call that made the pin.
 */
export function isReadable(c: Chat, p: Pin): boolean {
  return p.kind === 'answer' && p.seenAt === undefined && c.highlight?.pin !== p.id && (c.isIdle || p.prompt < c.prompts)
}
