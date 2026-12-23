import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanOptions, parseOptions } from '../src/options.ts'

const keysOf = (body: string) => parseOptions(body).map(o => `${o.key}${o.recommended === true ? '*' : ''}:${o.label}`)

test('inline (a) and (b) in one paragraph, recommendation named after them', () => {
  const body = 'Sign-in alerts need a push channel. (a) Use your server: run ntfy on the box, private. (b) Use ntfy.sh: free hosted topic, nothing to run. I recommend (a).'
  assert.deepEqual(keysOf(body), ['a*:Use your server', 'b:Use ntfy.sh'])
  assert.equal(parseOptions(body)[1]?.detail, 'free hosted topic, nothing to run.')
})

test('bold "(a) Yes, recommended." paragraphs', () => {
  const body = '**(a) Yes, recommended.** Limit new accounts to 10 per address a day.\n\n**(b) No.** Keep IP addresses out of this call.'
  assert.deepEqual(keysOf(body), ['a*:Yes', 'b:No'])
  assert.equal(parseOptions(body)[0]?.detail, 'Limit new accounts to 10 per address a day.')
})

test('"- **A: quote**" bullets and "I recommend **B**"', () => {
  const body = 'Three versions.\n\n- **A: "Apps knitted for us."** On the page now.\n- **B: "Apps we knit for us."** Yours.\n- **C: "Apps we knit for ourselves."** Stricter.\n\nI recommend **B**. A grammar teacher would want C.'
  assert.deepEqual(keysOf(body), ['a:"Apps knitted for us."', 'b*:"Apps we knit for us."', 'c:"Apps we knit for ourselves."'])
})

test('"A (recommended):" lines', () => {
  assert.deepEqual(keysOf('Pick one.\nA (recommended): ship it now\nB: wait for review'), ['a*:ship it now', 'b:wait for review'])
})

test('no options: plain prose, a lone (a), or letters out of order', () => {
  assert.deepEqual(parseOptions('Route 1 is now in the real page. Go ahead?'), [])
  assert.deepEqual(parseOptions('See note (a) in the spec.'), [])
  assert.deepEqual(parseOptions('(b) first then (a) second'), [])
})

test('cleanOptions keeps given keys, fills bad ones, needs two', () => {
  assert.deepEqual(cleanOptions([{ key: 'A', label: 'Yes', recommended: true }, { key: 'zz!', label: 'No', detail: ' later ' }]),
    [{ key: 'a', label: 'Yes', recommended: true }, { key: 'b', label: 'No', detail: 'later' }])
  assert.equal(cleanOptions([{ key: 'a', label: 'only' }]), null)
  assert.equal(cleanOptions('nope'), null)
})
