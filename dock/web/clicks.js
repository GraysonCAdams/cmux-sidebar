// How the pointer came to an option before it was pressed, and whether the click may be a slip. The
// numbers go to the viewer with the reply, which keeps them on this machine (clicks.jsonl).

/**
 * A pointer that was on the option for less than this may have pressed it by accident. Measured
 * 2026-12-25 on one person's clicks: accidents came after 40, 148 and 232 ms, meant ones after 339
 * and 1102 ms.
 */
const SLIP_MS = 300

/** A tap on a touch screen and the keyboard rest on nothing, so they never count as a slip. */
export const mayBeSlip = trace => trace.by === 'mouse' && trace.rested !== null && trace.rested < SLIP_MS

/** The pointer's last 1.5 s: [time, x, y]. */
let path = []
/** The option under the pointer, since when, and whether it came to a pointer that was not moving. */
let over = null
let press = null
const last = { scroll: -Infinity, key: -Infinity, focus: -Infinity, enter: -Infinity }
const now = () => performance.now()
const optionAt = e => e.target instanceof Element ? e.target.closest('.option') : null

function note(e) {
  const t = now()
  const p = path.at(-1)
  if (p && p[1] === e.clientX && p[2] === e.clientY) return
  path.push([t, e.clientX, e.clientY])
  while (path.length > 1 && t - path[0][0] > 1500) path.shift()
}

addEventListener('pointerover', e => {
  const el = optionAt(e)
  if (el === over?.el) return
  const moved = path.at(-1)
  const still = moved !== undefined && moved[1] === e.clientX && moved[2] === e.clientY && now() - moved[0] > 80
  over = el === null ? null : { el, at: now(), slidUnder: still }
}, true)
addEventListener('pointermove', note, { capture: true, passive: true })
addEventListener('pointerdown', e => {
  note(e)
  const el = optionAt(e)
  press = el === null ? null : { el, at: now(), x: e.clientX, y: e.clientY, type: e.pointerType, hadFocus: document.hasFocus() }
}, true)
addEventListener('scroll', () => { last.scroll = now() }, { capture: true, passive: true })
addEventListener('keydown', () => { last.key = now() }, true)
addEventListener('focus', () => { last.focus = now() })
document.documentElement.addEventListener('pointerenter', () => { last.enter = now() })

const since = t => Number.isFinite(t) ? Math.round(now() - t) : null
const length = pts => pts.slice(1).reduce((d, p, i) => d + Math.hypot(p[1] - pts[i][1], p[2] - pts[i][2]), 0)

/** What led to the click on `button`, whose card was drawn at `drawnAt` (performance.now()). Times in ms, distances in px. */
export function traceOf(button, drawnAt) {
  const t = press?.el === button ? press.at : now()
  const r = button.getBoundingClientRect()
  const recent = ms => length(path.filter(p => t - p[0] <= ms && p[0] <= t))
  return {
    by: press?.el === button ? press.type : 'keyboard',
    drawn: Math.round(t - drawnAt),
    rested: over?.el === button ? Math.round(t - over.at) : null,
    slidUnder: over?.el === button ? over.slidUnder : null,
    held: press?.el === button ? Math.round(now() - press.at) : null,
    travel100: Math.round(recent(100)),
    travel300: Math.round(recent(300)),
    travel1000: Math.round(recent(1000)),
    entered: since(last.enter),
    scrolled: since(last.scroll),
    typed: since(last.key),
    focused: since(last.focus),
    hadFocus: press?.el === button ? press.hadFocus : document.hasFocus(),
    at: press?.el === button ? [Math.round(press.x - r.left), Math.round(press.y - r.top)] : null,
    size: [Math.round(r.width), Math.round(r.height)],
    path: path.map(p => [Math.round(p[0] - t), Math.round(p[1] - r.left), Math.round(p[2] - r.top)]),
  }
}
