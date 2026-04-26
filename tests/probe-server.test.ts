import { strict as assert } from 'assert'
import { startProbeServer } from '../src/probe/server.js'
import { recordRequest, getSessionStore } from '../src/probe/index.js'
import { resetMetrics } from '../src/probe/metrics.js'

let passed = 0, failed = 0
function test(name: string, fn: () => Promise<void> | void) {
  return Promise.resolve(fn())
    .then(() => { passed++; console.log(`  ✓ ${name}`) })
    .catch((err) => { failed++; console.log(`  ✗ ${name}\n    ${err}`) })
}

const PORT = 19443

async function run() {
  resetMetrics()
  const server = startProbeServer({
    bind: '127.0.0.1',
    port: PORT,
    ttlSeconds: 60,
    maxSamples: 10,
  })

  const base = `http://127.0.0.1:${PORT}`

  await test('GET /_probe/metrics returns Prometheus text', async () => {
    recordRequest({ method: 'POST', path: '/v1/messages', postBody: {}, postHeaders: {} })
    const res = await fetch(`${base}/_probe/metrics`)
    assert.equal(res.status, 200)
    const body = await res.text()
    assert.match(body, /probe_requests_total/)
  })

  await test('GET /_probe/baseline returns canonical map', async () => {
    const res = await fetch(`${base}/_probe/baseline`)
    assert.equal(res.status, 200)
    const json = await res.json() as { endpoints: Record<string, unknown> }
    assert.ok(json.endpoints['POST /v1/messages'])
  })

  await test('POST /_probe/sessions creates session', async () => {
    const res = await fetch(`${base}/_probe/sessions`, { method: 'POST' })
    assert.equal(res.status, 201)
    const body = await res.json() as { session_id: string; started_at: string; expires_at: string }
    assert.ok(body.session_id)
    assert.ok(body.started_at)
    assert.ok(body.expires_at)
  })

  await test('GET /_probe/sessions lists active sessions', async () => {
    const res = await fetch(`${base}/_probe/sessions`)
    assert.equal(res.status, 200)
    const body = await res.json() as { sessions: { id: string }[] }
    assert.ok(body.sessions.length >= 1)
  })

  await test('GET /_probe/sessions/{id} returns samples', async () => {
    const created = await fetch(`${base}/_probe/sessions`, { method: 'POST' })
    const { session_id } = await created.json() as { session_id: string }
    recordRequest({ method: 'POST', path: '/v1/messages', postBody: { foo: 1 }, postHeaders: {} })
    const res = await fetch(`${base}/_probe/sessions/${session_id}`)
    assert.equal(res.status, 200)
    const body = await res.json() as { samples: unknown[] }
    assert.ok(body.samples.length >= 1)
  })

  await test('DELETE /_probe/sessions/{id} stops session and returns summary', async () => {
    const created = await fetch(`${base}/_probe/sessions`, { method: 'POST' })
    const { session_id } = await created.json() as { session_id: string }
    const res = await fetch(`${base}/_probe/sessions/${session_id}`, { method: 'DELETE' })
    assert.equal(res.status, 200)
    const body = await res.json() as { sample_count: number; stopped_at: string }
    assert.ok(body.stopped_at)
  })

  await test('GET /_probe/sessions/unknown returns 404', async () => {
    const res = await fetch(`${base}/_probe/sessions/does-not-exist`)
    assert.equal(res.status, 404)
  })

  await test('POST /_probe/something returns 404', async () => {
    const res = await fetch(`${base}/_probe/garbage`, { method: 'POST' })
    assert.equal(res.status, 404)
  })

  server.close()
  // close any active sessions to allow process exit
  for (const s of getSessionStore().list()) getSessionStore().stop(s.id)

  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed > 0 ? 1 : 0)
}

run()
