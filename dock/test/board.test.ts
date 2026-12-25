import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  addPin, addShow, ageOf, dismissShows, emptyChat, endTurn, isBehind, isPaneWanted, labelOf, linkOf, openNote, ordered, openShows, refNote, refOf,
  relateShow, removePins, setHighlight, startAutoTurn, startStep, startTurn, threadOf, writtenIn,
} from '../src/board.ts'
import { Store, chatKey } from '../src/store.ts'

const pin = (kind: 'answer' | 'decision', topic: string) => ({ kind, topic, question: `q ${topic}`, body: `body ${topic}` })

test('labels count decisions and answers separately and show decisions as a backtick', () => {
  let c = emptyChat('claude:s1')
  c = addPin(c, pin('answer', 'a'))
  c = addPin(c, pin('decision', 'd'))
  c = addPin(c, pin('answer', 'b'))
  assert.deepEqual(c.pins.map(p => p.label), ['A1', 'D1', 'A2'])
  assert.deepEqual(ordered(c).map(labelOf), ['`1', 'A1', 'A2'])
  assert.deepEqual(ordered(c).map(refOf), ['`1', '#A1', '#A2'])
})

test('supersedes drops the named items in any spelling and the counter keeps going', () => {
  let c = emptyChat('k')
  c = addPin(c, pin('decision', 'one'))
  c = addPin(c, pin('decision', 'two'))
  c = addPin(c, pin('answer', 'x'))
  c = addPin(c, pin('decision', 'three'), ['`1', '#a1'])
  assert.deepEqual(c.pins.map(p => p.label), ['D2', 'D3'])
  c = addPin(c, pin('decision', 'four'), ['D2'])
  assert.deepEqual(c.pins.map(p => p.label), ['D3', 'D4'])
})

test('clear removes by label, shown label or #label, and leaves the rest', () => {
  let c = emptyChat('k')
  c = addPin(c, pin('decision', 'one'))
  c = addPin(c, pin('answer', 'x'))
  c = addPin(c, pin('answer', 'y'))
  c = removePins(c, ['#A1', '`1'])
  assert.deepEqual(c.pins.map(p => p.label), ['A2'])
  c = removePins(c, ['nonsense'])
  assert.equal(c.pins.length, 1)
})

test('an answer is held back while it is the latest reply, then shows once more output follows', () => {
  let c = startTurn(emptyChat('k'))
  c = addPin(c, pin('answer', 'a'))
  c = startStep(c) // pin_item's own PostToolUse
  assert.equal(isBehind(c, c.pins[0]!), false)
  c = endTurn(c)
  assert.equal(isPaneWanted(c), false, 'the answer is still on screen in the chat')
  c = startTurn(c) // the next prompt is output below it, but the hold keeps the pane closed
  assert.equal(isBehind(c, c.pins[0]!), true)
  assert.equal(isPaneWanted(c), false)
  c = startStep(c)
  c = startStep(c)
  assert.equal(isPaneWanted(c), true)
})

test('a decision shows as soon as the turn ends, and the next prompt keeps it open', () => {
  let c = startTurn(emptyChat('k'))
  c = addPin(c, pin('decision', 'd'))
  c = startStep(c)
  assert.equal(isPaneWanted(c), false)
  c = endTurn(c)
  assert.equal(isPaneWanted(c), true)
  c = startTurn(c)
  assert.equal(c.pins.length, 1, 'a prompt acks nothing by itself')
  assert.equal(isPaneWanted(c, true), true, 'an open pane stays open')
})

test('highlight is set by reason and removed by the next prompt or an empty reason', () => {
  let c = setHighlight(emptyChat('k'), 'build ready')
  assert.equal(c.highlight?.reason, 'build ready')
  c = startTurn(c)
  assert.equal(c.highlight, undefined)
  c = setHighlight(setHighlight(c, 'x'), '')
  assert.equal(c.highlight, undefined)
})

test('a highlight made with a pin ends when that pin is read, cleared or superseded', () => {
  const flagged = (): ReturnType<typeof emptyChat> => {
    const c = addPin(addPin(emptyChat('k'), pin('answer', 'other')), pin('answer', 'email'))
    return setHighlight(c, 'New email', { pin: 'A2' })
  }
  assert.equal(removePins(flagged(), ['A1']).highlight?.reason, 'New email', 'another pin leaves it alone')
  assert.equal(removePins(flagged(), ['A2']).highlight, undefined, 'cleared')
  assert.equal(addPin(flagged(), pin('answer', 'newer'), ['A2']).highlight, undefined, 'superseded')
  const alone = setHighlight(addPin(emptyChat('k'), pin('answer', 'a')), 'Build broke', { body: 'It failed.' })
  assert.equal(removePins(alone, ['A1']).highlight?.body, 'It failed.', 'one with no pin stays')
})

test('a link takes a web page only', () => {
  assert.deepEqual(linkOf('https://example.com/a', 'Open email'), { url: 'https://example.com/a', label: 'Open email' })
  assert.deepEqual(linkOf('https://example.com/a', ''), { url: 'https://example.com/a' })
  assert.equal(linkOf('', 'x'), undefined)
  for (const bad of ['javascript:alert(1)', 'file:///etc/hosts', 'example.com']) assert.equal(linkOf(bad, ''), null, bad)
})

test('the open note lists ages and the ref note names only the items the prompt names', () => {
  let c = addPin(emptyChat('k'), pin('decision', 'ship it'))
  c = addPin(c, pin('answer', 'why'))
  c = startTurn(c)
  const note = openNote(c) ?? ''
  assert.match(note, /`1 \(decision, "ship it"\), pinned 1 of the user's messages ago/)
  assert.match(note, /clear_items/)
  assert.equal(openNote(emptyChat('k')), null)
  const ref = refNote(c, '`1 yes, go') ?? ''
  assert.match(ref, /`1 \(decision, "ship it"\)/)
  assert.doesNotMatch(ref, /A1/)
  assert.equal(refNote(c, 'no reference here'), null)
})

test('shows number per chat and previous threads versions together', () => {
  let c = emptyChat('k')
  const base = { tool: 'image' as const, title: 't', media: { path: '/x.png', file: '1.png' } }
  c = addShow(c, base).chat
  c = addShow(c, base).chat
  c = addShow(c, base, '#1').chat
  c = addShow(c, base, '3').chat
  assert.deepEqual(c.shows.map(s => [s.id, s.thread]), [['#1', 1], ['#2', 2], ['#3', 1], ['#4', 1]])
  assert.deepEqual(threadOf(c, 1).map(s => s.n), [1, 3, 4])
  assert.equal(addShow(c, base, '#99').show.thread, 5, 'an unknown previous starts a new thread')
})

test('clearing a show by #n takes its whole thread out, leaves pins and other work, and the note lists what is left', () => {
  let c = emptyChat('k')
  const base = { tool: 'image' as const, title: 'mock', media: { path: '/x.png', file: '1.png' } }
  c = addPin(c, pin('answer', 'a'))
  c = addShow(c, base).chat
  c = addShow(c, { ...base, title: 'other' }).chat
  c = addShow(c, { ...base, title: 'mock v2' }, '#1').chat
  assert.deepEqual(openShows(c).map(s => s.id), ['#2', '#3'])
  assert.match(openNote(c) ?? '', /#3 \(shown image, "mock v2"\)[\s\S]*Clear shown work by its #n/)
  const d = dismissShows(c, ['#1', 'A1', '`9', 'x'])
  assert.deepEqual(openShows(d).map(s => s.id), ['#2'], 'an older version clears the newest too')
  assert.equal(d.pins.length, 1, 'pin labels are not show refs')
  assert.equal(dismissShows(c, ['#99']), c, 'an unknown #n changes nothing')
  const e = removePins(dismissShows(d, ['2']), ['A1'])
  assert.equal(openNote(e), null)
})

test('store: chats persist to disk and load back', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ca-store-'))
  const s = new Store(join(dir, 'chats'), join(dir, 'media'))
  const c = s.ensure('codex', 'abc', { cwd: '/tmp' })
  s.update(c.key, x => addPin(x, pin('decision', 'persist')))
  const again = new Store(join(dir, 'chats'), join(dir, 'media'))
  again.load()
  assert.equal(again.get(chatKey('codex', 'abc'))?.pins[0]?.topic, 'persist')
})

test('store: shared mode lists every chat with something open, per-chat mode lists one', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ca-store-'))
  const s = new Store(join(dir, 'chats'), join(dir, 'media'))
  const a = s.ensure('claude', 'a')
  const b = s.ensure('codex', 'b')
  s.ensure('claude', 'never-used')
  s.update(a.key, x => addPin(x, pin('answer', 'one')))
  s.update(b.key, x => addShow(x, { tool: 'image', title: 'shot', media: { path: '/p.png' } }).chat)
  assert.deepEqual(new Set(s.visible().map(c => c.key)), new Set([a.key, b.key]))
  assert.deepEqual(s.visible(Date.now(), b.key).map(c => c.key), [b.key])
  s.update(b.key, x => ({ ...x, endedAt: Date.now() }))
  assert.deepEqual(s.visible().map(c => c.key), [a.key], 'an ended chat with shown work drops out')
})

test('store: a chat whose process is gone leaves the pane with its open decision, and comes back when it resumes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ca-store-'))
  const s = new Store(join(dir, 'chats'), join(dir, 'media'))
  const live = s.ensure('claude', 'live', { agentPid: 1 })
  const gone = s.ensure('claude', 'gone', { agentPid: 2 })
  const unknown = s.ensure('codex', 'no-pid')
  for (const c of [live, gone, unknown]) s.update(c.key, x => addPin(x, pin('decision', 'pick one')))
  assert.equal(s.visible().length, 3)
  assert.deepEqual(s.endDead(pid => pid !== 2).map(c => c.key), [gone.key])
  assert.deepEqual(new Set(s.visible().map(c => c.key)), new Set([live.key, unknown.key]))
  assert.deepEqual(s.visible(Date.now(), gone.key), [], 'per-chat mode does not list it either')
  assert.deepEqual(s.endDead(pid => pid !== 2), [], 'it ends once')
  s.update(gone.key, x => ({ ...x, agentPid: 3, endedAt: undefined }))
  assert.deepEqual(s.visible(Date.now(), gone.key)[0]?.pins.map(p => p.topic), ['pick one'])
})

test('store: a /clear rebinding a Claude pid ends the old chat', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ca-store-'))
  const s = new Store(join(dir, 'chats'), join(dir, 'media'))
  const old = s.ensure('claude', 'old')
  s.bindPid(42, old.key)
  const neu = s.ensure('claude', 'new')
  s.bindPid(42, neu.key)
  assert.notEqual(s.get(old.key)?.endedAt, undefined)
  assert.equal(s.pidToKey.get(42), neu.key)
})

test('store: kept media is a copy that outlives the original', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ca-store-'))
  const s = new Store(join(dir, 'chats'), join(dir, 'media'))
  const src = join(dir, 'shot.PNG')
  writeFileSync(src, 'png')
  const name = s.keep('claude:x', src, '1')
  assert.equal(name, '1.png')
  assert.ok(s.mediaPath('claude:x', name))
  assert.equal(s.mediaPath('claude:x', '../chats'), null)
  assert.ok(existsSync(src))
})

test('relateShow: a repeat stays quiet, a revision from another chat in the workspace replaces its card', () => {
  const img = (path: string, title = 'Compare sheet') => ({ tool: 'image' as const, title, media: { path, file: path.split('/').pop() } })
  const hashes = new Map<string, string>()
  const hashOf = (c: { key: string }, s: { media: { path: string } }) => hashes.get(`${c.key}:${s.media.path}`) ?? null
  let codex = emptyChat('codex:x', { workspaceId: 'W' })
  codex = addShow(codex, img('/a/compare-sheet.png')).chat
  hashes.set('codex:x:/a/compare-sheet.png', 'h1')
  const tagIn = emptyChat('claude:t', { workspaceId: 'W' })
  const other = emptyChat('claude:o', { workspaceId: 'V' })
  const chats = [codex, tagIn, other]

  const same = relateShow(chats, 'claude:t', 'W', img('/b/compare-sheet.png'), 'h1', hashOf)
  assert.deepEqual(same, { repeat: true, revises: [] }, 'the same bytes from a tag-in are a repeat')

  const rev = relateShow(chats, 'claude:t', 'W', img('/b/compare-sheet.png'), 'h2', hashOf)
  assert.deepEqual(rev, { repeat: false, revises: [{ chat: 'codex:x', n: 1, thread: 1 }] }, 'same name, new bytes revises the codex card')

  const byTitle = relateShow(chats, 'claude:t', 'W', img('/b/other.png', 'compare SHEET'), 'h3', hashOf)
  assert.equal(byTitle.revises.length, 1, 'a matching title also marks a revision')

  const elsewhere = relateShow(chats, 'claude:o', 'V', img('/c/compare-sheet.png'), 'h1', hashOf)
  assert.deepEqual(elsewhere, { repeat: false, revises: [] }, 'another workspace is unrelated')

  const cleared = dismissShows(codex, ['#1'])
  const afterClear = relateShow([cleared, tagIn], 'claude:t', 'W', img('/b/compare-sheet.png'), 'h2', hashOf)
  assert.deepEqual(afterClear, { repeat: false, revises: [] }, 'a revision of cleared work is a new card, shown once')
})

test('news from a job or another chat makes no item older and clears no highlight', () => {
  const note = '<system-reminder>\n[SYSTEM NOTIFICATION]\n<task-notification>\n<summary>done</summary>\n</task-notification>\n</system-reminder>'
  assert.equal(writtenIn(note), '')
  assert.equal(writtenIn(`${note}\nswitch them all`), 'switch them all', 'a message that came along with one')
  let c = addPin(emptyChat('k'), pin('answer', 'build'))
  c = setHighlight(c, 'ready to test', { pin: 'A1' })
  c = startAutoTurn(startAutoTurn(c))
  assert.equal(ageOf(c, c.pins[0]!), 0)
  assert.equal(c.highlight?.reason, 'ready to test')
  assert.equal(isPaneWanted(c), true, 'and the pane still shows it')
  assert.equal(ageOf(startTurn(c), c.pins[0]!), 1, 'a message of theirs counts')
})

test('one card per question: a newer answer takes the place of one on the same topic or question', () => {
  let c = addPin(emptyChat('k'), { ...pin('answer', 'Memory'), question: 'Memory?' })
  c = addPin(c, { ...pin('decision', 'Memory'), question: 'Restart them?' })
  c = addPin(c, { ...pin('answer', 'memory'), question: 'Hello? Memory?' })
  assert.deepEqual(c.pins.map(p => p.id), ['D1', 'A2'], 'the decision stays')
  c = addPin(c, { ...pin('answer', 'Mac memory'), question: 'hello? memory?' })
  c = addPin(c, { ...pin('answer', 'Chrome'), question: 'Why so many windows?' })
  assert.deepEqual(c.pins.map(p => p.id), ['D1', 'A3', 'A4'])
})
