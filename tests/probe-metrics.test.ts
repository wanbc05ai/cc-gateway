import { strict as assert } from 'assert'
import {
  resetMetrics,
  incRequest,
  incUnknownField,
  incUnknownEndpoint,
  incRewriteMismatch,
  incBodySkipped,
  incBufferDropped,
  getMetricsText,
} from '../src/probe/metrics.js'

let passed = 0, failed = 0
function test(name: string, fn: () => Promise<void> | void) {
  return Promise.resolve(fn())
    .then(() => { passed++; console.log(`  ✓ ${name}`) })
    .catch((err) => { failed++; console.log(`  ✗ ${name}\n    ${err}`) })
}

async function run() {
  await test('getMetricsText returns Prometheus format', async () => {
    resetMetrics()
    incRequest('POST /v1/messages')
    incRequest('POST /v1/messages')
    const text = await getMetricsText()
    assert.match(text, /probe_requests_total\{path="POST \/v1\/messages"\} 2/)
  })

  await test('counts unknown fields by path/field/location', async () => {
    resetMetrics()
    incUnknownField('POST /v1/messages', 'new_field', 'body')
    incUnknownField('POST /v1/messages', 'x-new-telemetry', 'header')
    const text = await getMetricsText()
    assert.match(text, /probe_unknown_fields_total\{[^}]*field="new_field"[^}]*\} 1/)
    assert.match(text, /probe_unknown_fields_total\{[^}]*location="header"[^}]*\} 1/)
  })

  await test('counts unknown endpoints', async () => {
    resetMetrics()
    incUnknownEndpoint('POST /v1/something_new')
    const text = await getMetricsText()
    assert.match(text, /probe_unknown_endpoint_total\{path="POST \/v1\/something_new"\} 1/)
  })

  await test('counts rewrite mismatch', async () => {
    resetMetrics()
    incRewriteMismatch('POST /v1/messages', 'metadata.user_id.device_id')
    const text = await getMetricsText()
    assert.match(text, /probe_rewrite_mismatch_total/)
  })

  await test('counts body skipped and buffer dropped', async () => {
    resetMetrics()
    incBodySkipped('POST /v1/messages', 'non-json')
    incBufferDropped('session-abc')
    const text = await getMetricsText()
    assert.match(text, /probe_body_skipped_total/)
    assert.match(text, /probe_buffer_dropped_total/)
  })

  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed > 0 ? 1 : 0)
}

run()
