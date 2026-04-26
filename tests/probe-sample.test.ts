import { strict as assert } from 'assert'
import { buildSample, hashValue } from '../src/probe/sample.js'
import { lookupCanonical } from '../src/probe/baseline.js'

let passed = 0, failed = 0
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ✓ ${name}`) }
  catch (err) { failed++; console.log(`  ✗ ${name}\n    ${err}`) }
}

test('hashValue is deterministic and short', () => {
  const a = hashValue('hello')
  const b = hashValue('hello')
  assert.equal(a, b)
  assert.equal(a.length, 16)  // 8 bytes hex = 16 chars
  assert.notEqual(hashValue('hello'), hashValue('world'))
})

test('buildSample marks known endpoint', () => {
  const body = { metadata: { user_id: { device_id: 'CANONICAL' } } }
  const headers = { 'authorization': 'x', 'anthropic-version': '2023-06-01' }
  const baseline = lookupCanonical('POST', '/v1/messages')!
  const sample = buildSample({
    method: 'POST', path: '/v1/messages',
    postBody: body, postHeaders: headers, baseline,
  })
  assert.equal(sample.endpoint_known, true)
  assert.equal(sample.path, 'POST /v1/messages')
})

test('buildSample separates known/unknown body fields', () => {
  const body = { metadata: { user_id: { device_id: 'X', NEW_FIELD: 'leak' } }, NEW_TOP: 1 }
  const baseline = lookupCanonical('POST', '/v1/messages')!
  const sample = buildSample({
    method: 'POST', path: '/v1/messages',
    postBody: body, postHeaders: {}, baseline,
  })
  assert.ok(sample.body.fields_unknown.includes('metadata.user_id.NEW_FIELD'))
  assert.ok(sample.body.fields_unknown.includes('NEW_TOP'))
  assert.ok(sample.body.fields_known.includes('metadata.user_id.device_id'))
})

test('buildSample separates known/unknown headers (case-insensitive)', () => {
  const baseline = lookupCanonical('POST', '/v1/messages')!
  const sample = buildSample({
    method: 'POST', path: '/v1/messages',
    postBody: {}, postHeaders: { 'Authorization': 'x', 'X-New-Telemetry': 'y' },
    baseline,
  })
  assert.ok(sample.headers.known.includes('authorization'))
  assert.ok(sample.headers.unknown.includes('x-new-telemetry'))
})

test('buildSample records lengths only, not values', () => {
  const baseline = lookupCanonical('POST', '/v1/messages')!
  const sample = buildSample({
    method: 'POST', path: '/v1/messages',
    postBody: { messages: [{ role: 'user', content: 'super secret prompt' }] },
    postHeaders: {}, baseline,
  })
  assert.equal(sample.body.fields_lengths['messages[].content'], 'super secret prompt'.length)
  // Values are not stored anywhere on the sample
  const blob = JSON.stringify(sample)
  assert.equal(blob.includes('super secret prompt'), false)
})

test('buildSample hashes designated hashFields and skips other values', () => {
  const baseline = lookupCanonical('POST', '/v1/messages')!
  const sample = buildSample({
    method: 'POST', path: '/v1/messages',
    postBody: { metadata: { user_id: { device_id: 'CANON' } } }, postHeaders: {}, baseline,
  })
  assert.equal(sample.body.hash_values['metadata.user_id.device_id'], hashValue('CANON'))
})

test('buildSample handles unknown endpoint (null baseline)', () => {
  const sample = buildSample({
    method: 'POST', path: '/v1/never_seen',
    postBody: { foo: 1 }, postHeaders: { 'x-y': '1' }, baseline: null,
  })
  assert.equal(sample.endpoint_known, false)
  assert.deepEqual(sample.body.fields_known, [])
  assert.ok(sample.body.fields_unknown.includes('foo'))
})

test('buildSample includes rewrite_audit when preBody provided', () => {
  const baseline = lookupCanonical('POST', '/v1/messages')!
  const sample = buildSample({
    method: 'POST', path: '/v1/messages',
    preBody: { metadata: { user_id: { device_id: 'CLIENT_VAL' } } },
    postBody: { metadata: { user_id: { device_id: 'CANON_VAL' } } },
    postHeaders: {}, baseline,
  })
  assert.equal(sample.rewrite_audit!['metadata.user_id.device_id'].pre, hashValue('CLIENT_VAL'))
  assert.equal(sample.rewrite_audit!['metadata.user_id.device_id'].post, hashValue('CANON_VAL'))
})

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed > 0 ? 1 : 0)
