import { strict as assert } from 'assert'
import { Canonical, validateBaseline, lookupCanonical } from '../src/probe/baseline.js'

let passed = 0, failed = 0
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ✓ ${name}`) }
  catch (err) { failed++; console.log(`  ✗ ${name}\n    ${err}`) }
}

test('Canonical contains POST /v1/messages', () => {
  const entry = lookupCanonical('POST', '/v1/messages')
  assert.ok(entry, 'expected entry for POST /v1/messages')
  assert.ok(entry.bodyPaths.has('metadata.user_id.device_id'))
  assert.ok(entry.headers.has('anthropic-version'))
  assert.ok(entry.hashFields.has('metadata.user_id.device_id'))
})

test('Canonical contains POST /api/event_logging/batch', () => {
  const entry = lookupCanonical('POST', '/api/event_logging/batch')
  assert.ok(entry, 'expected entry for event_logging')
})

test('lookupCanonical returns null for unknown path', () => {
  assert.equal(lookupCanonical('POST', '/v1/unknown_endpoint'), null)
})

test('lookupCanonical strips query string', () => {
  const entry = lookupCanonical('POST', '/v1/messages?beta=true')
  assert.ok(entry)
})

test('validateBaseline rejects empty map', () => {
  assert.throws(() => validateBaseline(new Map()), /empty/i)
})

test('validateBaseline accepts populated map', () => {
  validateBaseline(Canonical)  // should not throw
})

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed > 0 ? 1 : 0)
