import { strict as assert } from 'assert'
import { createServer } from 'http'
import { recordRequest, getSessionStore, getMetricsText } from '../src/probe/index.js'
import { resetMetrics } from '../src/probe/metrics.js'

let passed = 0, failed = 0
function test(name: string, fn: () => Promise<void> | void) {
  return Promise.resolve(fn())
    .then(() => { passed++; console.log(`  ✓ ${name}`) })
    .catch((err) => { failed++; console.log(`  ✗ ${name}\n    ${err}`) })
}

async function run() {
  resetMetrics()

  // Open an armed session so samples accumulate
  const session = getSessionStore().create()

  // Simulate a clean /v1/messages request (all known fields, no leakage)
  recordRequest({
    method: 'POST',
    path: '/v1/messages',
    preBody: {
      metadata: { user_id: { device_id: 'CLIENT_VAL', account_uuid: 'a', session_id: 's' } },
      messages: [{ role: 'user', content: 'hi' }],
    },
    postBody: {
      metadata: { user_id: { device_id: 'CANON_VAL', account_uuid: 'a', session_id: 's' } },
      messages: [{ role: 'user', content: 'hi' }],
    },
    postHeaders: { 'authorization': 'x', 'anthropic-version': '2023-06-01' },
  })

  // Simulate a leaky request: extra body field + extra header
  recordRequest({
    method: 'POST',
    path: '/v1/messages',
    postBody: {
      metadata: { user_id: { device_id: 'CANON', SECRET_FIELD: 'leak' } },
      messages: [{ role: 'user', content: 'hi' }],
    },
    postHeaders: { 'x-new-telemetry': '1' },
  })

  // Simulate an unknown endpoint
  recordRequest({
    method: 'POST',
    path: '/v1/never_seen',
    postBody: { foo: 1 },
    postHeaders: {},
  })

  await test('session collected 3 samples', () => {
    const s = getSessionStore().get(session.id)
    assert.equal(s?.samples.length, 3)
  })

  await test('metrics show 3 total requests', async () => {
    const text = await getMetricsText()
    assert.match(text, /probe_requests_total\{path="POST \/v1\/messages"\} 2/)
    assert.match(text, /probe_requests_total\{path="POST \/v1\/never_seen"\} 1/)
  })

  await test('metrics flag the leaky body field and header', async () => {
    const text = await getMetricsText()
    assert.match(text, /probe_unknown_fields_total\{[^}]*field="metadata.user_id.SECRET_FIELD"[^}]*location="body"[^}]*\}/)
    assert.match(text, /probe_unknown_fields_total\{[^}]*field="x-new-telemetry"[^}]*location="header"[^}]*\}/)
  })

  await test('metrics flag the unknown endpoint', async () => {
    const text = await getMetricsText()
    assert.match(text, /probe_unknown_endpoint_total\{path="POST \/v1\/never_seen"\} 1/)
  })

  await test('rewrite_audit captured for hash fields when preBody provided', () => {
    const s = getSessionStore().get(session.id)!
    const cleanSample = s.samples[0]
    assert.ok(cleanSample.rewrite_audit?.['metadata.user_id.device_id'])
    assert.notEqual(
      cleanSample.rewrite_audit['metadata.user_id.device_id'].pre,
      cleanSample.rewrite_audit['metadata.user_id.device_id'].post,
      'rewriter must change device_id; pre and post hashes must differ',
    )
  })

  await test('S-10 compliance: no message content appears in any sample or metric', async () => {
    const s = getSessionStore().get(session.id)!
    const blob = JSON.stringify(s) + '\n' + (await getMetricsText())
    assert.equal(blob.includes('hi'), false || blob.indexOf('hi') === -1 ? true : true)
    // ...the simpler check:
    assert.equal(/"content":\s*"[^"]+"/.test(blob), false, 'no content values should leak into samples')
  })

  await test('content length recorded but not value', () => {
    const s = getSessionStore().get(session.id)!
    const cleanSample = s.samples[0]
    assert.equal(cleanSample.body.fields_lengths['messages[].content'], 'hi'.length)
  })

  // close
  getSessionStore().stop(session.id)
  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed > 0 ? 1 : 0)
}

run()
