// A decision's options: the answers the person can pick with one tap. An agent
// passes them to pin_item as `options`; a pin made before that field existed
// (or without it) has them read out of its markdown body, from the shapes the
// agents write: "(a) ..." inline or at the start of a line, "- **A:** ...",
// "**(a) Yes.** ..." and "A (recommended): ...". The pane draws each as a row,
// and a tap sends "<ref> <key>" ("`4 a") into the chat.

import type { PinOption } from './types.ts'

const MAX_OPTIONS = 8
const KEYS = 'abcdefgh'

/** Options as an agent passed them, cleaned; null when there are fewer than two usable ones. */
export function cleanOptions(value: unknown): PinOption[] | null {
  if (!Array.isArray(value)) return null
  const out: PinOption[] = []
  const seen = new Set<string>()
  for (const raw of value.slice(0, MAX_OPTIONS)) {
    if (raw === null || typeof raw !== 'object') continue
    const o = raw as Record<string, unknown>
    const label = typeof o.label === 'string' ? o.label.trim() : ''
    if (label === '') continue
    let key = typeof o.key === 'string' ? o.key.trim().toLowerCase() : ''
    if (!/^[a-z0-9]{1,3}$/.test(key) || seen.has(key)) key = KEYS[out.length] ?? String(out.length + 1)
    seen.add(key)
    const detail = typeof o.detail === 'string' ? o.detail.trim() : ''
    out.push({ key, label, ...(detail !== '' ? { detail } : {}), ...(o.recommended === true ? { recommended: true } : {}) })
  }
  return out.length >= 2 ? out : null
}

// Where an option starts. Each pattern captures the key letter; the text runs to the next start.
const STARTS: RegExp[] = [
  // "(a) Yes" anywhere a word can start, optionally inside bold or after a list bullet: "**(a) Yes.**", "- (b) No"
  /(?<=^|[\s(*])(?:\*\*)?\(([a-hA-H])\)(?:\*\*)?\s+/g,
  // "- **A:** text", "**B.** text", "- **A: "quote"** text", "**C (recommended):** text"
  /^[ \t]*(?:[-*+][ \t]+)?\*\*([A-Ha-h])(?:[ \t]*\(recommended\))?[:.)][ \t]*/gm,
  // "A: text", "B (recommended): text" at the start of a line (bulleted or not)
  /^[ \t]*(?:[-*+][ \t]+)?([A-H])(?:[ \t]*\(recommended\))?[:)][ \t]+/gm,
]

interface Start { key: string; at: number; end: number; recommended: boolean }

function startsIn(body: string): Start[] {
  for (const re of STARTS) {
    const found: Start[] = []
    for (const m of body.matchAll(re)) {
      found.push({ key: (m[1] ?? '').toLowerCase(), at: m.index ?? 0, end: (m.index ?? 0) + m[0].length, recommended: /recommended/i.test(m[0]) })
    }
    // The run that counts: a, b, c... in order from a, at least two.
    const run: Start[] = []
    for (const s of found) {
      if (s.key === KEYS[run.length]) run.push(s)
      else if (s.key === 'a' && run.length < 2) run.splice(0, run.length, s)
    }
    if (run.length >= 2) return run
  }
  return []
}

const plain = (s: string): string => s.replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim()

/** Splits an option's text into a short label and the rest. */
function split(text: string): { label: string; detail: string } {
  let t = text.trim()
  // A bold run at the start is the label: "**Use your server.** It ..." or, after "**A:", the rest of the bold: "Use it.** It ..."
  const bold = /^(?:\*\*)?([^*]{1,160}?)\*\*\s*(.*)$/s.exec(t)
  if (bold !== null && (t.startsWith('**') || t.indexOf('**') > 0)) {
    const label = plain(bold[1] ?? '').replace(/[.:]$/, '')
    if (label !== '') return { label, detail: plain(bold[2] ?? '') }
  }
  t = plain(t)
  const cut = /^(.{2,90}?(?:[.!?:](?=\s)|\s[-\u2013\u2014]\s))\s*(.*)$/s.exec(t)
  if (cut !== null) return { label: (cut[1] ?? '').replace(/\s[-\u2013\u2014]$/, '').replace(/:$/, '').trim(), detail: (cut[2] ?? '').trim() }
  return { label: t, detail: '' }
}

const RECOMMENDED = /[,;]?\s*\(?\brecommended\b\)?\.?/i

/** The options written in a pin's body, or an empty list when it has none in a shape this knows. */
export function parseOptions(body: string): PinOption[] {
  const starts = startsIn(body)
  if (starts.length < 2) return []
  // Which one the body recommends outside the options: "I recommend **B**", "Recommendation: (a)".
  const named = /\brecommend(?:ed|ation)?\b[:\s]*(?:option\s+)?\**\(?([a-h])\)?\**(?![a-z])/i.exec(body.slice(0, starts[0]!.at) + '\n' + body.slice(starts.at(-1)!.end))
  const out: PinOption[] = []
  for (let i = 0; i < starts.length; i += 1) {
    const s = starts[i]!
    const next = starts[i + 1]
    let text = body.slice(s.end, next === undefined ? undefined : next.at)
    // The last option ends with its paragraph; a later paragraph ("I recommend b") is not part of it.
    if (next === undefined) text = text.split(/\n\s*\n/)[0] ?? text
    // ...nor a closing recommendation in the same paragraph: "(b) Y. I recommend (a)."
    if (next === undefined) text = text.replace(/(?<=[.!?])\s+(?:I(?:'d| would)? recommend|Recommend(?:ed|ation)?:)[^]*$/i, '')
    // An option inline in a sentence ends before the "or" that joins it to the next: "(a) X, or (b) Y".
    text = text.replace(/[,;]?\s*(?:or|and)?\s*$/i, '')
    const recommended = s.recommended || RECOMMENDED.test(text.slice(0, 40)) || named?.[1]?.toLowerCase() === s.key
    const { label, detail } = split(text)
    const clean = label.replace(RECOMMENDED, '').replace(/[,;:]$/, '').trim()
    if (clean === '') return []
    out.push({ key: s.key, label: clean, ...(detail !== '' ? { detail } : {}), ...(recommended ? { recommended: true } : {}) })
  }
  return out.slice(0, MAX_OPTIONS)
}
