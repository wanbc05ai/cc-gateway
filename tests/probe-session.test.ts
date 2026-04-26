import { strict as assert } from 'assert'
import { SessionStore } from '../src/probe/session.js'

let passed = 0, failed = 0
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ✓ ${name}`) }
  catch (err) { failed++; console.log(`  ✗ ${name}\n    ${err}`) }
}

test('create returns id and started_at', () => {
  const store = new SessionStore({ ttlMs: 1000, maxSamples: 10 })
  const s = store.create()
  assert.ok(s.id)
  assert.ok(s.started_at)
})

test('append stores samples up to maxSamples then drops oldest', () => {
  const store = new SessionStore({ ttlMs: 60_000, maxSamples: 3 })
  const { id } = store.create()
  for (let i = 0; i < 5; i++) store.append(id, { ts: 'x', path: `p${i}`, body: { fields_known: [], fields_unknown: [] }, headers: { known: [], unknown: [] } } as any)
  const s = store.get(id)
  assert.equal(s?.samples.length, 3)
  assert.equal(s?.samples[0].path, 'p2')  // oldest 2 dropped
})

test('append after stop is a no-op', () => {
  const store = new SessionStore({ ttlMs: 60_000, maxSamples: 10 })
  const { id } = store.create()
  store.stop(id)
  store.append(id, { path: 'x' } as any)
  assert.equal(store.get(id)?.samples.length, 0)
})

test('list returns active sessions', () => {
  const store = new SessionStore({ ttlMs: 60_000, maxSamples: 10 })
  const a = store.create()
  const b = store.create()
  const ids = store.list().map(s => s.id).sort()
  assert.deepEqual(ids, [a.id, b.id].sort())
})

test('TTL reaper auto-stops expired sessions', async () => {
  const store = new SessionStore({ ttlMs: 50, maxSamples: 10 })
  const { id } = store.create()
  await new Promise(r => setTimeout(r, 100))
  store.reapExpired()
  const s = store.get(id)
  assert.equal(s?.stopped_at !== undefined, true, 'expected stopped_at set after TTL')
})

test('stop returns summary with sample count', () => {
  const store = new SessionStore({ ttlMs: 60_000, maxSamples: 10 })
  const { id } = store.create()
  store.append(id, { path: 'a' } as any)
  store.append(id, { path: 'b' } as any)
  const summary = store.stop(id)
  assert.equal(summary?.sample_count, 2)
})

test('any() returns true if any session is active', () => {
  const store = new SessionStore({ ttlMs: 60_000, maxSamples: 10 })
  assert.equal(store.any(), false)
  store.create()
  assert.equal(store.any(), true)
})

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed > 0 ? 1 : 0)
