// The pane: one page in one Dock tab. Shared mode shows a tab per chat plus
// All (All selected unless ?tab= or the last choice says otherwise). Per-chat
// mode shows only the chat selected in cmux and follows it as you switch
// workspaces. ?chat=<key> pins the page to one chat (older per-chat tabs).
// The viewer pushes a version number over /api/events on every change; the
// page refetches /api/state and redraws only the cards whose data changed. The
// others stay in the page untouched, so a playing clip or a running web page is
// never torn down by an unrelated update, and the card in view does not move.

import { marked } from '/vendor/marked.js'
import DOMPurify from '/vendor/purify.js'
import { mayBeSlip, traceOf } from './clicks.js'

const TOKEN = document.querySelector('meta[name="ca-token"]').content
const params = new URLSearchParams(location.search)
const ONLY = params.get('chat')
const ALL = '__all__'

let state = { chats: [], config: { mode: 'shared' } }
let selected = ONLY ?? params.get('tab') ?? localStorage.getItem('ca.tab') ?? ALL
/** The chat whose workspace is selected in cmux ('' when it has none); per-chat mode shows only it. */
let focusKey = ''
const perChat = () => !ONLY && state.config.mode === 'per-chat'
/** The chats the page lists right now. */
const viewChats = () => ONLY ? state.chats
  : perChat() ? state.chats.filter(c => c.key === focusKey)
  : selected === ALL ? state.chats : state.chats.filter(c => c.key === selected)
/** The pin card each chat has open; '' means the person closed it. */
const openCard = new Map()
/** Per show card: which compare view and which version is up. */
const view = new Map()

const $ = id => document.getElementById(id)
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue
    if (k === 'class') el.className = v
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k === 'style') el.style.cssText = v
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid instanceof Node ? kid : String(kid))
  return el
}

async function api(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ca-token': TOKEN }, body: JSON.stringify(body) })
  return r.ok ? r.json() : null
}

/**
 * Cards taken off the pane at the tap, before the viewer answers: "p:<chat>:<pin id>" and
 * "s:<chat>:<thread>". A failed send, ack or clear puts the card back.
 */
const gone = new Set()
async function optimistic(keys, call, failText) {
  for (const k of keys) gone.add(k)
  render()
  let ok = false
  try { ok = await call() } catch { ok = false }
  if (!ok) {
    for (const k of keys) gone.delete(k)
    render(true)
    toast(typeof failText === 'function' ? failText() : failText, 8000) // long enough to notice: the tap did nothing
  }
  return ok
}

function toast(text, ms = 1400) {
  const t = $('toast')
  t.textContent = text
  t.classList.add('is-on')
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => t.classList.remove('is-on'), ms)
}

// A link opens in the person's own browser. Left to the page, cmux opens a target=_blank link,
// and a Cmd- or middle-click, as another tab in the Dock.
async function openLink(e) {
  const a = e.target instanceof Element ? e.target.closest('a[href]') : null
  if (a === null || e.button > 1) return
  e.preventDefault()
  if (a.getAttribute('href').startsWith('#')) return
  if (!(await api('/api/browse', { url: a.href }).catch(() => null))?.ok) toast('Not opened: only web links open from here')
}
addEventListener('click', openLink)
addEventListener('auxclick', openLink)

const hhmm = at => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const mediaUrl = (chat, file) => `/media/${encodeURIComponent(chat)}/${encodeURIComponent(file)}`
const baseName = p => p.slice(p.lastIndexOf('/') + 1)

function markdown(text) {
  const div = h('div', { class: 'md' })
  div.innerHTML = DOMPurify.sanitize(marked.parse(text, { gfm: true, breaks: false }))
  for (const a of div.querySelectorAll('a')) a.target = '_blank'
  const blocks = [...div.querySelectorAll('pre > code.language-mermaid')]
  if (blocks.length > 0) {
    for (const code of blocks) {
      const box = h('div', { class: 'mermaid' })
      box.textContent = code.textContent
      code.parentElement.replaceWith(box)
    }
    renderMermaid(div)
  }
  return div
}

let mermaidReady = null
function renderMermaid(root) {
  mermaidReady ??= new Promise((ok, fail) => {
    const s = h('script', { src: '/vendor/mermaid.js' })
    s.onload = () => {
      window.mermaid.initialize({
        startOnLoad: false, securityLevel: 'strict', theme: 'base', darkMode: true,
        themeVariables: {
          background: '#100f0f', primaryColor: '#282726', primaryTextColor: '#cecdc3', primaryBorderColor: '#575653',
          secondaryColor: '#1c1b1a', tertiaryColor: '#1c1b1a', lineColor: '#878580', textColor: '#cecdc3',
          edgeLabelBackground: '#1c1b1a', fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif', fontSize: '13px',
        },
      })
      ok(window.mermaid)
    }
    s.onerror = fail
    document.head.append(s)
  })
  mermaidReady.then(m => m.run({ nodes: [...root.querySelectorAll('.mermaid')] })).catch(() => {})
}

// ---- the ref chip: the label exactly as you type it in a prompt; a click copies it

function refChip(pin) {
  const tick = pin.ref.startsWith('`')
  const text = tick ? pin.ref.slice(1) : pin.ref.slice(1)
  return h('span', {
    class: 'ref', role: 'button', tabindex: '0', title: `Copy ${pin.ref} to reply with`,
    onclick: e => { e.stopPropagation(); navigator.clipboard?.writeText(`${pin.ref} `); toast(`Copied ${pin.ref}`) },
  }, h('span', { class: 'tick' }, tick ? '`' : '#'), text)
}

// ---- pins

function defaultOpen(chat) {
  if (chat.pins.some(p => p.id === chat.highlight?.pin)) return chat.highlight.pin
  const behind = chat.pins.filter(p => p.behind)
  const d = behind.find(p => p.kind === 'decision')
  return (d ?? behind[behind.length - 1] ?? chat.pins[chat.pins.length - 1])?.id ?? null
}

const listsAll = () => !ONLY && !perChat() && selected === ALL

/**
 * With every chat listed, the one card that opens by itself: the newest item. One per chat would
 * push the others out of view. It changes only while the pane is left at the top, so a card being
 * read does not fold when another chat pins something, or once it is gone.
 */
let autoOpen = null
function chooseOpen(chats, holding) {
  const pins = chats.flatMap(c => c.pins.filter(p => !gone.has(`p:${c.key}:${p.id}`)).map(p => ({ key: `${c.key}:${p.id}`, at: p.at })))
  if (holding && pins.some(p => p.key === autoOpen)) return
  autoOpen = pins.reduce((a, b) => (a === null || b.at > a.at ? b : a), null)?.key ?? null
}

function isOpenPin(chat, pin) {
  const chosen = openCard.get(chat.key)
  if (chosen !== undefined) return chosen === pin.id
  if (listsAll() && chat.highlight?.pin !== pin.id) {
    const key = `${chat.key}:${pin.id}`
    return autoOpen === key || Boolean(drafts.get(key)) // an unsent reply stays in view
  }
  return defaultOpen(chat) === pin.id
}

/** Switches cmux to the chat's own tab (its workspace when no tab shows it). */
async function goTo(chat) {
  const r = await api('/api/go', { chat: chat.key })
  if (!r?.ok) toast(chat.ended ? 'That chat has ended' : 'That chat has no open workspace')
}

/** The chat a card came from, in shared view: its agent glyph and name. A tap goes to the chat. */
function chatChip(chat) {
  return h('button', {
    class: 'chip go', title: `Go to ${chat.title} (${chat.cwd})`,
    onclick: e => { e.stopPropagation(); goTo(chat) },
  }, h('span', { class: 'glyph' }, chat.agent === 'codex' ? '\u2B21' : '\u2731'), chat.title)
}

function pinCard(chat, pin, withChip) {
  const open = isOpenPin(chat, pin)
  const head = h('button', {
    class: 'card-head', 'aria-expanded': String(open),
    onclick: () => { openCard.set(chat.key, open ? '' : pin.id); render(); reportView() },
  },
  refChip(pin),
  h('span', { class: 'topic' }, pin.topic),
  withChip ? chatChip(chat) : null,
  !pin.behind && pin.kind === 'answer' ? h('span', { class: 'tag', title: 'Still the latest reply in the chat' }, 'in chat') : null,
  h('span', { class: 'meta' }, hhmm(pin.at)))
  const reason = chat.highlight?.pin === pin.id ? chat.highlight.reason : null
  const card = h('article', { class: `card ${pin.kind}${open ? ' is-open' : ''}${reason ? ' is-flag' : ''}` }, head)
  if (open) {
    const body = h('div', { class: 'card-body' })
    if (reason && !`${pin.topic} ${pin.question}`.toLowerCase().includes(reason.toLowerCase())) body.append(h('p', { class: 'flag-reason' }, reason))
    if (pin.question) body.append(h('p', { class: 'question' }, pin.question))
    body.append(markdown(pin.body))
    const dup = pin.image ? shownWith(chat, pin.image.path) : null
    if (dup) {
      body.append(h('button', { class: 'btn quiet shown-link', onclick: () =>
        document.querySelector(`[data-thread="${CSS.escape(`${chat.key}:${dup.thread}`)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) },
        `Image in #${dup.n} below`))
    } else if (pin.image) body.append(imageFigure(chat.key, pin.image.file, pin.image.path, pin.image.width, pin.image.height))
    if (pin.kind === 'decision') body.append(optionRows(chat, pin))
    body.append(h('div', { class: 'actions' }, linkButton(pin.link),
      h('button', { class: 'btn', onclick: () => optimistic([`p:${chat.key}:${pin.id}`], async () => (await api('/api/ack', { chat: chat.key, ids: [pin.id] }))?.ok === true, 'Not acked: the viewer did not answer') }, 'Ack'),
      h('button', { class: 'btn quiet', title: `Open ${chat.title} with ${pin.ref} typed in its message box`, onclick: () => replyAs(chat, pin) }, `Reply as ${pin.ref}`)))
    card.append(body)
  }
  return card
}

/** The page a card is about, in the person's browser (see openLink). */
function linkButton(link) {
  return link ? h('a', { class: 'btn', href: link.url, target: '_blank', title: link.url }, link.label || 'Open link') : null
}

/** A highlight made without a pin: its reason, what it says, its page and its chat. */
function flagCard(chat, withChip) {
  const { reason, body, link, at } = chat.highlight
  return h('article', { class: 'card flag is-open is-flag' },
    h('div', { class: 'card-head is-static' }, h('span', { class: 'topic' }, reason), withChip ? chatChip(chat) : null, h('span', { class: 'meta' }, hhmm(at))),
    h('div', { class: 'card-body' },
      body ? markdown(body) : h('p', { class: 'question' }, 'The chat gave no details. Open it to see why.'),
      h('div', { class: 'actions' }, linkButton(link),
        h('button', { class: 'btn', title: `Go to ${chat.title}`, onclick: () => goTo(chat) }, 'Go to chat'),
        h('button', { class: 'btn quiet', onclick: () => optimistic([`h:${chat.key}:${at}`], async () => (await api('/api/unhighlight', { chat: chat.key }))?.ok === true, 'Not dismissed: the viewer did not answer') }, 'Dismiss'))))
}

/** Opens the pin's chat with "<ref> " typed in its composer, unsent. Copies it instead if the chat cannot take it. */
async function replyAs(chat, pin) {
  const r = await api('/api/draft', { chat: chat.key, pin: pin.id })
  if (r?.ok) return
  navigator.clipboard?.writeText(`${pin.ref} `)
  toast(`Copied ${pin.ref}: ${r?.reason ?? 'the viewer did not answer'}`)
}

// ---- a decision's options: a tap sends "<ref> <key>" into the chat as the person's reply

/** Sends the reply and takes the card off at once; it comes back if the send fails. `trace` is how the click was made. */
async function say(chat, pin, text, trace) {
  if (chat.ended) { toast(`${chat.title} has ended; nothing sent`); return false }
  let r = null
  const ok = await optimistic([`p:${chat.key}:${pin.id}`], async () => {
    r = await api('/api/say', { chat: chat.key, pin: pin.id, text, trace })
    return r?.ok === true
  }, () => `Not sent: ${r?.reason ?? 'the viewer did not answer'}`)
  if (ok) toast(`Sent ${r.sent} to ${chat.title}`)
  return ok
}

/** A click that may be a slip asks here first, in place of its row. Nothing is sent until "Yes". */
function askFirst(chat, pin, o, row, trace) {
  const yes = h('button', { class: 'btn', type: 'button', disabled: true, onclick: () => say(chat, pin, o.key, { ...trace, asked: true }) }, 'Yes, send it')
  const back = () => check.replaceWith(row)
  const check = h('div', { class: 'option-check', role: 'group', onkeydown: e => { if (e.key === 'Escape') back() } },
    h('p', {}, 'Did you mean to pick ', h('b', {}, o.label), '?'),
    h('div', { class: 'option-check-actions' }, h('button', { class: 'btn quiet', type: 'button', onclick: back }, 'No, go back'), yes))
  row.replaceWith(check)
  // The second half of a double click must not answer the question.
  setTimeout(() => { yes.disabled = chat.ended }, 400)
}

function optionRows(chat, pin) {
  const box = h('div', { class: 'options' })
  const drawnAt = performance.now()
  for (const o of pin.options ?? []) {
    box.append(h('button', {
      class: `option${o.recommended ? ' is-rec' : ''}`, type: 'button', disabled: chat.ended,
      title: chat.ended ? 'This chat has ended' : `Send ${pin.ref} ${o.key}`,
      onclick: async e => {
        const b = e.currentTarget
        const trace = traceOf(b, drawnAt)
        if (mayBeSlip(trace)) return askFirst(chat, pin, o, b, trace)
        b.disabled = true
        await say(chat, pin, o.key, trace)
        b.disabled = chat.ended
      },
    },
    h('span', { class: 'option-key' }, o.key),
    h('span', { class: 'option-text' },
      h('span', { class: 'option-label' }, o.label),
      o.recommended ? h('span', { class: 'option-rec' }, 'recommended') : null,
      o.detail ? h('span', { class: 'option-detail' }, o.detail) : null)))
  }
  const field = h('input', { class: 'option-other', type: 'text', placeholder: chat.ended ? 'This chat has ended' : 'other...', disabled: chat.ended,
    'aria-label': `Reply to ${pin.ref}`, enterkeyhint: 'send', 'data-draft': `${chat.key}:${pin.id}` })
  field.value = drafts.get(field.dataset.draft) ?? ''
  field.addEventListener('input', () => drafts.set(field.dataset.draft, field.value))
  field.addEventListener('keydown', async e => {
    if (e.key !== 'Enter' || e.isComposing || field.value.trim() === '') return
    e.preventDefault()
    field.disabled = true
    if (await say(chat, pin, field.value)) { field.value = ''; drafts.delete(field.dataset.draft) }
    field.disabled = chat.ended
  })
  box.append(h('div', { class: 'option-other-row' }, h('span', { class: 'option-key quiet' }, pin.ref), field))
  return box
}

// ---- images and zoom

function imageFigure(chat, file, path, w, hgt) {
  const src = mediaUrl(chat, file)
  // A click opens macOS Quick Look; Option-click, or a viewer that cannot reach Quick Look, zooms in the pane.
  const img = h('img', { class: 'media-img', src, alt: baseName(path), loading: 'lazy', title: 'Click: Quick Look · Option-click: zoom here',
    onclick: async e => { if (e.altKey || !(await api('/api/quicklook', { chat, file }))?.ok) zoom(src, path) } })
  const size = h('span', {}, w ? `${w} × ${hgt}` : '')
  img.addEventListener('load', () => { if (!w) size.textContent = `${img.naturalWidth} × ${img.naturalHeight}` })
  return h('figure', { class: 'figure' }, img, h('figcaption', { class: 'media-cap' }, h('span', {}, baseName(path)), size))
}

let zoomActual = false
function zoom(src, name) {
  const stage = $('lightbox-stage')
  stage.replaceChildren()
  const img = h('img', { src, alt: name })
  img.addEventListener('load', () => layoutZoom(img))
  stage.append(img)
  $('lightbox-name').textContent = name
  $('lightbox').hidden = false
  layoutZoom(img)
}
function layoutZoom(img) {
  const stage = $('lightbox-stage')
  stage.classList.toggle('is-actual', zoomActual)
  stage.classList.toggle('is-fit', !zoomActual)
  // Actual pixels: one image pixel per device pixel, so a 2x screenshot shows at full Retina sharpness.
  img.style.width = zoomActual && img.naturalWidth ? `${img.naturalWidth / devicePixelRatio}px` : ''
  $('lightbox-scale').textContent = zoomActual ? 'Fit' : 'Actual pixels'
}
$('lightbox-scale').onclick = () => { zoomActual = !zoomActual; const img = $('lightbox-stage').querySelector('img'); if (img) layoutZoom(img) }
$('lightbox-close').onclick = () => { $('lightbox').hidden = true }
$('lightbox-stage').addEventListener('click', e => { if (e.target.tagName === 'IMG') { zoomActual = !zoomActual; layoutZoom(e.target) } })
addEventListener('keydown', e => { if (e.key === 'Escape') $('lightbox').hidden = true })

// ---- shown work

function versionsOf(chat, show) {
  const thread = chat.shows.filter(s => s.thread === show.thread)
  const extra = (thread[0].versions ?? []).map((v, i) => ({ ...v, n: `v${i + 1}`, label: v.note || `earlier ${i + 1}` }))
  return { thread, extra }
}

// The open shown card of this chat whose image is the file at `path`, as its
// newest version, or null. A pin whose image was shown again after it links to
// that card instead of drawing the image twice (a card shown before the pin is
// cleared at the pin, server side).
function shownWith(chat, path) {
  if (!path) return null
  let hit = null
  for (const s of chat.shows) {
    if (gone.has(`s:${chat.key}:${s.thread}`)) continue
    if (s.media?.path === path || s.compare?.path === path) hit = s
  }
  return hit && chat.shows.filter(x => x.thread === hit.thread).at(-1)
}

function showCard(chat, latest, withChip) {
  const { thread, extra } = versionsOf(chat, latest)
  const st = view.get(`${chat.key}${latest.thread}`) ?? {}
  const show = thread.find(s => s.n === st.n) ?? latest
  const card = h('article', { class: 'card shown is-open', 'data-thread': `${chat.key}:${latest.thread}` })
  // In shared view a tap on the head goes to the chat; its buttons keep their own action.
  card.append(h('div', { class: 'card-head', style: withChip ? '' : 'cursor:default',
    onclick: e => { if (withChip && !e.target.closest('button')) goTo(chat) } },
    h('span', { class: 'ref', style: 'cursor:default' }, h('span', { class: 'tick' }, '#'), String(show.n)),
    h('span', { class: 'topic' }, show.title),
    withChip ? chatChip(chat) : null,
    h('span', { class: 'tag' }, show.format ?? show.tool),
    h('span', { class: 'meta' }, hhmm(show.at)),
    h('button', { class: 'btn quiet card-clear', title: 'Clear from the pane',
      onclick: () => optimistic([`s:${chat.key}:${latest.thread}`], async () => (await api('/api/dismiss', { items: [{ chat: chat.key, thread: latest.thread }] }))?.ok === true, 'Not cleared: the viewer did not answer') }, 'Clear')))
  const body = h('div', { class: 'card-body' })
  const setView = patch => { view.set(`${chat.key}${latest.thread}`, { ...st, ...patch }); render() }

  const extraSel = extra.find(v => v.n === st.n)
  if (extraSel) body.append(mediaFor(chat, { ...show, media: extraSel, compare: undefined }, st, setView))
  else body.append(mediaFor(chat, show, st, setView))

  if (thread.length + extra.length > 1) {
    const row = h('div', { class: 'versions' }, 'Versions')
    for (const v of extra) row.append(h('button', { 'aria-pressed': String(st.n === v.n), title: v.label, onclick: () => setView({ n: v.n }) }, v.n))
    for (const s of thread) row.append(h('button', { 'aria-pressed': String(show.n === s.n && !extraSel), title: hhmm(s.at), onclick: () => setView({ n: s.n }) }, `#${s.n}`))
    body.append(row)
  }
  body.append(qa(show, card))
  const links = h('div', { class: 'actions' })
  if (show.url) links.append(h('a', { class: 'btn quiet', href: show.url, target: '_blank' }, 'Open page'))
  if (show.pr) links.append(h('a', { class: 'btn quiet', href: /^\d+$/.test(show.pr) ? '#' : show.pr, target: '_blank' }, `PR ${show.pr}`))
  if (links.childElementCount > 0) body.append(links)
  body.append(h('div', { class: 'path', title: show.media.path }, show.media.path))
  card.append(body)
  return card
}

function mediaFor(chat, show, st, setView) {
  const src = m => (show.tool === 'html' ? null : mediaUrl(chat.key, m.file))
  const after = show.label || 'Updated'
  const before = show.compareLabel || 'Original'
  if (show.tool === 'image') {
    if (!show.compare) return imageFigure(chat.key, show.media.file, show.media.path)
    const mode = st.mode ?? (innerWidth >= 700 ? 'side' : 'slider')
    const seg = h('div', { class: 'seg' }, ...[['after', after], ['before', before], ['side', 'Side by side'], ['slider', 'Slider']].map(([m, t]) =>
      h('button', { 'aria-pressed': String(mode === m), onclick: () => setView({ mode: m }) }, t)))
    let stage
    if (mode === 'after') stage = imageFigure(chat.key, show.media.file, show.media.path)
    else if (mode === 'before') stage = imageFigure(chat.key, show.compare.file, show.compare.path)
    else if (mode === 'side') stage = h('div', { class: 'pair' },
      h('div', { class: 'pair-side' }, h('div', { class: 'side-name' }, before), imageFigure(chat.key, show.compare.file, show.compare.path)),
      h('div', { class: 'pair-side' }, h('div', { class: 'side-name' }, after), imageFigure(chat.key, show.media.file, show.media.path)))
    else stage = slider(src(show.compare), src(show.media), before, after,
      side => quickLook(chat.key, side === 'before' ? show.compare : show.media, src(side === 'before' ? show.compare : show.media)))
    return h('div', {}, seg, stage)
  }
  if (show.tool === 'video') {
    if (!show.compare) return h('video', { class: 'lead', src: `${src(show.media)}#t=0.1`, controls: true, playsinline: true, preload: 'auto' })
    const a = h('video', { src: `${src(show.compare)}#t=0.1`, controls: true, playsinline: true, preload: 'auto', muted: true })
    const b = h('video', { class: 'lead', src: `${src(show.media)}#t=0.1`, controls: true, playsinline: true, preload: 'auto' })
    syncVideos(b, a)
    return h('div', { class: 'pair' },
      h('div', { class: 'pair-side' }, h('div', { class: 'side-name' }, before), a),
      h('div', { class: 'pair-side' }, h('div', { class: 'side-name' }, after), b))
  }
  if (show.tool === 'audio') return h('audio', { class: 'lead', src: src(show.media), controls: true, preload: 'metadata' })
  if (show.tool === 'document') {
    if (show.format === 'pdf') return webView(baseName(show.media.path), src(show.media), h('iframe', { class: 'pdf', src: src(show.media), title: show.title }))
    const box = h('div', { class: 'doc' }, 'Loading...')
    fetch(src(show.media)).then(r => r.text()).then(text => {
      box.replaceChildren(show.format === 'mermaid' ? markdown('```mermaid\n' + text + '\n```') : markdown(text))
    })
    return box
  }
  if (show.tool === 'html') {
    const page = side => `/raw/${encodeURIComponent(chat.key)}/${show.n}/${encodeURIComponent(baseName((side === 'before' ? show.compare : show.media).path))}${side === 'before' ? '?side=before' : ''}`
    const frame = side => {
      const box = h('div', { class: 'html-frame' })
      const f = h('iframe', { src: page(side), sandbox: 'allow-scripts allow-forms', title: show.title, loading: 'lazy' })
      box.append(f)
      new ResizeObserver(() => { f.style.transform = `scale(${box.clientWidth / 1280})` }).observe(box)
      return box
    }
    if (!show.compare) return webView(baseName(show.media.path), page('after'), frame('after'))
    return h('div', { class: 'pair' }, webView(before, page('before'), frame('before')), webView(after, page('after'), frame('after')))
  }
  return h('div', {}, show.media.path)
}

/** A page shown in a frame, under a bar with its name and, at the top right, the way to open it in the person's browser. */
function webView(name, href, frame) {
  return h('div', { class: 'web' },
    h('div', { class: 'web-bar' }, h('span', { class: 'web-name' }, name),
      h('a', { class: 'btn', href, target: '_blank', title: `Open ${name} in your browser` }, 'Open in browser')),
    frame)
}

/** Opens a kept file in macOS Quick Look; falls back to the in-pane zoom when the viewer cannot. */
async function quickLook(chatKey, media, src) {
  if (!(await api('/api/quicklook', { chat: chatKey, file: media.file }))?.ok) zoom(src, media.path)
}

/**
 * Before/after with a draggable cut. A drag moves the cut; a tap (under 6 px of travel) leaves
 * the cut where it was and opens the side tapped, left of the cut being the before, in Quick Look.
 */
function slider(beforeSrc, afterSrc, beforeName, afterName, onTap) {
  const box = h('div', { class: 'slider', role: 'slider', 'aria-label': 'Before and after', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '50', tabindex: '0' },
    h('img', { src: beforeSrc, alt: beforeName }),
    h('div', { class: 'after' }, h('img', { src: afterSrc, alt: afterName })),
    h('div', { class: 'handle' }),
    h('span', { class: 'label l' }, beforeName), h('span', { class: 'label r' }, afterName))
  const set = pct => {
    const p = Math.max(0, Math.min(100, pct))
    box.style.setProperty('--cut', `${p}%`)
    box.setAttribute('aria-valuenow', String(Math.round(p)))
  }
  const at = e => { const r = box.getBoundingClientRect(); set(((e.clientX - r.left) / r.width) * 100) }
  let down = null
  box.addEventListener('pointerdown', e => {
    e.preventDefault() // no selection or image drag while sliding
    box.focus()
    box.setPointerCapture(e.pointerId)
    down = { x: e.clientX, cut: Number(box.getAttribute('aria-valuenow')), moved: false }
  })
  box.addEventListener('pointermove', e => {
    if (!box.hasPointerCapture(e.pointerId) || down === null) return
    if (Math.abs(e.clientX - down.x) >= 6) down.moved = true
    if (down.moved) at(e)
  })
  box.addEventListener('pointerup', e => {
    if (down !== null && !down.moved && onTap) {
      const r = box.getBoundingClientRect()
      onTap(((e.clientX - r.left) / r.width) * 100 < down.cut ? 'before' : 'after')
    } else if (down !== null && !down.moved) at(e)
    down = null
  })
  box.addEventListener('keydown', e => {
    const now = Number(box.getAttribute('aria-valuenow'))
    if (e.key === 'ArrowLeft') set(now - 5)
    if (e.key === 'ArrowRight') set(now + 5)
  })
  return box
}

/** The after side leads; the before side follows its play, pause and seeks. */
function syncVideos(lead, follow) {
  lead.addEventListener('play', () => { follow.currentTime = lead.currentTime; follow.play().catch(() => {}) })
  lead.addEventListener('pause', () => follow.pause())
  lead.addEventListener('seeked', () => { follow.currentTime = lead.currentTime })
  lead.addEventListener('ratechange', () => { follow.playbackRate = lead.playbackRate })
}

function qa(show, card) {
  const box = h('div', { class: 'qa' })
  const player = () => card.querySelector('.lead')
  const timed = show.tool === 'video' || show.tool === 'audio'
  if (show.summary?.length) {
    for (const s of show.summary) box.append(h('div', { class: 'summary-line' },
      h('span', { class: `mark ${s.ok ? 'ok' : 'bad'}` }, s.ok ? '✓' : '✗'), h('span', {}, s.label),
      s.total !== undefined ? h('span', { class: 'n' }, `${s.passed ?? 0}/${s.total}`) : null))
  }
  // The time column shows only in a clip whose list has times; elsewhere it would only indent.
  const hasTimes = list => timed && list.some(x => x.at !== undefined)
  let showTimes = false
  const seekBtn = at => !showTimes ? null : h('button', {
    class: 'at', disabled: !timed || at === undefined, title: timed && at !== undefined ? `Jump to ${clock(at)}` : undefined,
    onclick: () => { const p = player(); if (p && at !== undefined) { p.currentTime = at; p.play().catch(() => {}) } },
  }, at === undefined ? '' : clock(at))
  if (show.changes?.length) {
    showTimes = hasTimes(show.changes)
    box.append(h('div', { class: 'qa-head' }, show.changesTitle || 'What changed'))
    box.append(h('ul', { class: 'list' }, ...show.changes.map(c => h('li', {}, seekBtn(c.at),
      h('span', { class: 'what' }, c.url ? h('a', { href: c.url, target: '_blank' }, c.title) : c.title, c.detail ? h('span', { class: 'detail' }, c.detail) : null)))))
  }
  if (show.checks?.length) {
    showTimes = hasTimes(show.checks)
    box.append(h('div', { class: 'qa-head' }, 'Checks'))
    const rows = show.checks.map(c => {
      const li = h('li', { 'data-at': c.at ?? '' }, h('span', { class: `mark ${c.ok ? 'ok' : 'bad'}` }, c.ok ? '✓' : '✗'), seekBtn(c.at),
        h('span', { class: 'what' }, c.name, c.step ? h('span', { class: 'detail' }, c.step) : null,
          !c.ok && (c.expected || c.actual) ? h('span', { class: 'fail-detail' }, `expected ${c.expected ?? '?'} · got ${c.actual ?? '?'}`) : null))
      return { li, c }
    })
    box.append(h('ul', { class: 'list' }, ...rows.map(r => r.li)))
    // In a clip, a check waits until playback reaches its moment, then shows its result.
    if (timed) queueMicrotask(() => {
      const p = player()
      if (!p) return
      const tick = () => {
        for (const { li, c } of rows) {
          const pending = c.at !== undefined && p.currentTime + 0.05 < c.at && !p.ended
          li.classList.toggle('is-pending', pending)
          const m = li.querySelector('.mark')
          m.className = `mark ${pending ? 'wait' : c.ok ? 'ok' : 'bad'}`
          m.textContent = pending ? '·' : c.ok ? '✓' : '✗'
        }
      }
      for (const ev of ['timeupdate', 'seeked', 'ended']) p.addEventListener(ev, tick)
      p.addEventListener('loadedmetadata', tick)
      tick()
    })
  }
  return box
}

// ---- tabs

function seenKey(key) { return `ca.seen.${key}` }
function newestAt(chat) {
  const pins = chat.pins.filter(p => p.behind || (p.kind === 'decision' && chat.isIdle)).map(p => p.at)
  return Math.max(0, ...pins, ...chat.shows.map(s => s.at))
}
function isNew(chat) { return newestAt(chat) > Number(localStorage.getItem(seenKey(chat.key)) ?? 0) }
function markSeen(chats) {
  if (document.visibilityState !== 'visible') return
  for (const c of chats) localStorage.setItem(seenKey(c.key), String(Math.max(newestAt(c), Date.now())))
}

function renderTabs() {
  const tabs = $('tabs')
  if (ONLY || perChat()) { tabs.hidden = true; return }
  tabs.hidden = false
  const chats = state.chats
  if (selected !== ALL && !chats.some(c => c.key === selected)) selected = ALL
  const tab = (key, name, extra = {}) => h('button', {
    class: `tab${extra.isNew ? ' is-new' : ''}${extra.ended ? ' is-ended' : ''}${extra.flag ? ' is-flag' : ''}`,
    role: 'tab', 'aria-selected': String(selected === key), title: extra.title,
    onclick: () => { selected = key; localStorage.setItem('ca.tab', key); render(true) },
  },
  extra.agent ? h('span', { class: 'tab-agent' }, extra.agent === 'codex' ? 'CX' : extra.agent === 'claude' ? 'CC' : '··') : null,
  h('span', { class: 'tab-name' }, name),
  extra.n ? h('span', { class: 'tab-n', title: `${extra.n} decision${extra.n > 1 ? 's' : ''} waiting` }, extra.n) : null,
  extra.isNew && selected !== key && !extra.n ? h('span', { class: 'tab-dot', title: 'Something new' }) : null)
  const totalD = chats.reduce((n, c) => n + c.pins.filter(p => p.kind === 'decision').length, 0)
  tabs.replaceChildren(
    tab(ALL, 'All', { n: totalD, isNew: chats.some(isNew) }),
    ...chats.map(c => tab(c.key, c.title, {
      agent: c.agent, n: c.pins.filter(p => p.kind === 'decision').length, isNew: isNew(c), ended: c.ended,
      flag: c.highlight !== null, title: `${c.title} · ${c.agent} · ${c.cwd}${c.ended ? ' · ended' : ''}${c.highlight ? ` · ${c.highlight.reason}` : ''}`,
    })))
}

// ---- main list, keyed so unchanged cards keep their DOM

const drawn = new Map()
// Text typed in a card's reply field, by chat and pin, so a card rebuilt by an
// update, or the pane reloaded when the Dock switches chats, comes back with
// it. Kept in localStorage, which outlives a reload.
const drafts = {
  all: () => { try { return JSON.parse(localStorage.getItem('ca.drafts') ?? '{}') } catch { return {} } },
  get(k) { return this.all()[k] },
  set(k, v) { const d = this.all(); if (v === '') delete d[k]; else d[k] = v; localStorage.setItem('ca.drafts', JSON.stringify(d)) },
  delete(k) { this.set(k, '') },
}

function keyed(key, data, make) {
  const sig = JSON.stringify(data)
  const had = drawn.get(key)
  if (had && had.sig === sig) return had.el
  const el = make()
  el.dataset.card = key
  drawn.set(key, { sig, el })
  return el
}

/**
 * Makes `kids` the children of `parent`, leaving in place every one that is already there. An
 * iframe taken out of the page reloads, and a clip stops, even when it goes straight back.
 */
function place(parent, kids) {
  const keep = new Set(kids)
  for (const el of [...parent.childNodes]) if (!keep.has(el)) el.remove()
  let at = parent.firstChild
  for (const el of kids) {
    if (el === at) at = at.nextSibling
    else parent.insertBefore(el, at)
  }
}

/** The list's sections, kept between redraws for the same reason. */
const sections = new Map()

// ---- the card being looked at stays put while others come, go and grow around it

/** Where each card was when last looked at, the one that must not move, and the scroll offset then. */
const eye = { key: null, tops: new Map(), y: 0 }
const cards = () => [...$('main').querySelectorAll('[data-card]')]
/** The bottom of the sticky bar and tabs: cards show below it. */
const ceiling = () => ($('tabs').hidden ? document.querySelector('.bar') : $('tabs')).getBoundingClientRect().bottom
/** Cards that arrived out of sight above, until they are seen. */
const above = new Set()

/** Notes where the cards are. The one to hold is `key`, or else the one that fills most of the view. */
function look(key) {
  const roof = ceiling()
  let most = 0
  // Scrolling moves by whole pixels, so a held card can be a fraction off its place. Its place is
  // kept, or the fractions would add up over many updates.
  const place = key !== undefined && key === eye.key ? eye.tops.get(key) : undefined
  eye.key = key ?? null
  eye.y = pageYOffset
  eye.tops.clear()
  for (const el of cards()) {
    const r = el.getBoundingClientRect()
    eye.tops.set(el.dataset.card, r.top)
    const seen = Math.min(r.bottom, innerHeight) - Math.max(r.top, roof)
    if (key === undefined && seen > most) { most = seen; eye.key = el.dataset.card }
    if (r.bottom > roof + 8) above.delete(el.dataset.card)
  }
  if (place !== undefined && Math.abs(eye.tops.get(key) - place) < 1) eye.tops.set(key, place)
  for (const k of above) if (!eye.tops.has(k)) above.delete(k)
  $('above').hidden = above.size === 0
  $('above').textContent = `\u2191 ${above.size} new above`
}

/** Scrolls so the held card is back where it was; if it is gone, the nearest card above it that is left, or else below. */
function hold() {
  if (eye.key === null) return
  const order = [...eye.tops.keys()]
  const i = order.indexOf(eye.key)
  const left = new Map(cards().map(el => [el.dataset.card, el]))
  const key = [eye.key, ...order.slice(0, i).reverse(), ...order.slice(i + 1)].find(k => left.has(k))
  if (key === undefined) return
  const by = left.get(key).getBoundingClientRect().top - eye.tops.get(key)
  if (Math.abs(by) >= 0.5) {
    // A short list cannot scroll far enough by itself: it gets the missing room at its end.
    const room = () => document.documentElement.scrollHeight - innerHeight - pageYOffset
    if (by > room()) document.body.style.paddingBottom = `${parseFloat(document.body.style.paddingBottom || 0) + by - room()}px`
    scrollBy({ top: by, behavior: 'instant' })
  }
  look(key)
}

/** Someone is in the pane: the pointer is on it, a shown page has the focus, or a clip is playing. */
const attended = () => document.documentElement.matches(':hover') || document.activeElement?.tagName === 'IFRAME'
  || [...$('main').querySelectorAll('audio, video')].some(m => !m.paused)

addEventListener('scroll', () => {
  if (Math.abs(pageYOffset - eye.y) < 1) return // hold() did it
  const extra = parseFloat(document.body.style.paddingBottom || 0)
  if (extra > 0) document.body.style.paddingBottom = `${Math.max(0, extra - (document.documentElement.scrollHeight - innerHeight - pageYOffset))}px`
  look()
}, { passive: true })
document.documentElement.addEventListener('pointerenter', () => look())
// A tap that opens or closes a card holds that card.
addEventListener('pointerdown', e => { const c = e.target instanceof Element ? e.target.closest('[data-card]') : null; if (c) look(c.dataset.card) }, true)
// Pictures and pages take their height after they are drawn.
new ResizeObserver(hold).observe($('main'))
$('above').onclick = () => { scrollTo({ top: 0, behavior: 'instant' }); look() }

function render(force = false) {
  // Left at the top with nobody in it, the pane shows what is new; otherwise nothing in view moves.
  const holding = pageYOffset > 4 || attended()
  if (holding) look(eye.tops.has(eye.key) && Math.abs(pageYOffset - eye.y) < 1 ? eye.key : undefined)
  const had = new Map(cards().map(el => [el.dataset.card, el]))
  // Updates from any chat redraw this list, and moving a focused field, even
  // into a new section and straight back, takes its focus (WebKit sends no
  // blur for it). So the field being typed in is noted before anything moves
  // and gets its focus and caret back at the end.
  const active = document.activeElement
  const typing = active?.dataset?.draft && $('main').contains(active)
    ? { key: active.dataset.draft, start: active.selectionStart, end: active.selectionEnd } : null
  if (force) drawn.clear()
  renderTabs()
  for (const b of document.querySelectorAll('.mode button')) b.setAttribute('aria-checked', String(b.dataset.mode === state.config.mode))
  const chats = viewChats()
  chooseOpen(chats, holding)
  const all = listsAll()
  const pins = chats.flatMap(c => c.pins.filter(p => !gone.has(`p:${c.key}:${p.id}`)).map(p => ({ c, p })))
  $('count').textContent = pins.length ? String(pins.length) : ''
  // A highlighted item leads the list, so it is not repeated under Decisions or Answers.
  const isFlagged = ({ c, p }) => c.highlight?.pin === p.id
  const decisions = pins.filter(x => x.p.kind === 'decision' && !isFlagged(x))
  const answers = pins.filter(x => x.p.kind === 'answer' && !isFlagged(x))
  const latestShows = chats.flatMap(c => {
    const byThread = new Map()
    for (const s of c.shows) byThread.set(s.thread, s)
    return [...byThread.values()].filter(s => !gone.has(`s:${c.key}:${s.thread}`)).map(s => ({ c, s }))
  }).sort((a, b) => b.s.at - a.s.at)

  const out = []
  const section = (cls, title, items) => {
    if (items.length === 0) return null
    if (!sections.has(cls)) sections.set(cls, h('section', { class: 'section' }))
    place(sections.get(cls), [h('h2', { class: `section-head ${cls}` }, title, h('span', { class: 'n' }, String(items.length))), ...items])
    return sections.get(cls)
  }
  const cardOf = ({ c, p }) => keyed(`p:${c.key}:${p.id}`,
    [p, isOpenPin(c, p), all, c.title, c.ended, shownWith(c, p.image?.path)?.n, isFlagged({ c, p }) && c.highlight.reason], () => pinCard(c, p, all))
  const flagged = chats.flatMap(c => {
    if (!c.highlight) return []
    if (!c.highlight.pin) return gone.has(`h:${c.key}:${c.highlight.at}`) ? [] : [keyed(`h:${c.key}`, [c.highlight, all, c.title], () => flagCard(c, all))]
    return pins.filter(x => x.c === c && isFlagged(x)).map(cardOf)
  })
  out.push(section('flagged', 'Highlighted', flagged))
  out.push(section('decisions', 'Decisions', decisions.map(cardOf)))
  const answered = section('answers', 'Answers', answers.map(cardOf))
  // Clear all: acks the answers this view lists (the selected chat's, or every chat's on All),
  // one ack per chat. Decisions are left alone: they wait on a choice.
  answered?.querySelector('.section-head').append(h('button', { class: 'btn quiet head-btn',
    onclick: () => {
      const byChat = new Map()
      for (const { c, p } of answers) byChat.set(c.key, [...(byChat.get(c.key) ?? []), p.id])
      return optimistic(answers.map(({ c, p }) => `p:${c.key}:${p.id}`), async () =>
        (await Promise.all([...byChat].map(([chat, ids]) => api('/api/ack', { chat, ids })))).every(r => r?.ok === true),
        'Not cleared: the viewer did not answer')
    } }, 'Clear all'))
  out.push(answered)
  const shown = section('shown', 'Shown', latestShows.map(({ c, s }) =>
    keyed(`s:${c.key}:${s.thread}`, [c.shows.filter(x => x.thread === s.thread), view.get(`${c.key}${s.thread}`), all, c.title], () => showCard(c, s, all))))
  // Clear all: only the shown work this view lists (the selected chat's, or every chat's on All).
  shown?.querySelector('.section-head').append(h('button', { class: 'btn quiet head-btn',
    onclick: () => optimistic(latestShows.map(({ c, s }) => `s:${c.key}:${s.thread}`), async () => (await api('/api/dismiss', { items: latestShows.map(({ c, s }) => ({ chat: c.key, thread: s.thread })) }))?.ok === true, 'Not cleared: the viewer did not answer') }, 'Clear all'))
  out.push(shown)
  const parts = out.filter(Boolean)
  if (parts.length === 0) {
    parts.push(h('p', { class: 'empty' }, state.chats.length === 0 && !ONLY
      ? [h('b', {}, 'Nothing needs you.'), ' Answers, decisions and the work agents show you land here, with a tab per chat.']
      : [h('b', {}, 'Nothing open in this chat.'), ' New pins and shown work appear here as the agent makes them.']))
  }
  place($('main'), parts)
  if (holding) {
    const roof = ceiling()
    hold()
    if (had.size > 0) for (const el of cards()) if (had.get(el.dataset.card) !== el && el.getBoundingClientRect().bottom <= roof) above.add(el.dataset.card)
    look(eye.key ?? undefined)
  } else eye.key = null
  if (typing) {
    const field = $('main').querySelector(`[data-draft="${CSS.escape(typing.key)}"]`)
    if (field && !field.disabled) {
      field.focus({ preventScroll: true })
      field.setSelectionRange(typing.start, typing.end)
    }
  }
  markSeen(chats)
}

// ---- what the person has open, for the prompt note

function reportView() {
  if (document.visibilityState !== 'visible') return
  for (const c of viewChats()) {
    const id = c.pins.find(p => isOpenPin(c, p))?.id ?? null
    api('/api/view', { chat: c.key, id })
  }
}
setInterval(reportView, 15000)
document.addEventListener('visibilitychange', () => { reportView(); if (document.visibilityState === 'visible') render() })

for (const b of document.querySelectorAll('.mode button')) {
  b.onclick = async () => {
    const r = await api('/api/config', { mode: b.dataset.mode })
    if (r) { state.config = r; render(true); toast(r.mode === 'shared' ? 'Every chat, with a tab each' : 'Only the chat you have open') }
  }
}

async function refresh() {
  const r = await fetch(`/api/state${ONLY ? `?chat=${encodeURIComponent(ONLY)}` : ''}`)
  if (!r.ok) return
  state = await r.json()
  if (ONLY) document.title = `${state.chats[0]?.title ?? 'Chat'} · Needs attention`
  render()
}

const events = new EventSource('/api/events')
events.addEventListener('v', () => refresh())
// Per-chat mode shows the chat selected in cmux. In shared mode a page filtered to one chat's
// tab follows it too; on All it stays on All.
events.addEventListener('focus', e => {
  const was = focusKey
  focusKey = e.data
  if (ONLY) return
  if (perChat()) { if (was !== focusKey) render(true); return }
  if (selected === ALL || selected === e.data || e.data === '') return
  selected = e.data
  localStorage.setItem('ca.tab', selected)
  render(true)
})
refresh().then(reportView)
