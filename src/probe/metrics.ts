import { Counter, Registry } from 'prom-client'

let registry = new Registry()

let requests: Counter
let unknownFields: Counter
let unknownEndpoint: Counter
let rewriteMismatch: Counter
let bodySkipped: Counter
let bufferDropped: Counter

function buildCounters() {
  requests = new Counter({
    name: 'probe_requests_total',
    help: 'Total requests observed by /_probe',
    labelNames: ['path'],
    registers: [registry],
  })
  unknownFields = new Counter({
    name: 'probe_unknown_fields_total',
    help: 'Fields seen on outbound requests that are not in the canonical baseline',
    labelNames: ['path', 'field', 'location'],
    registers: [registry],
  })
  unknownEndpoint = new Counter({
    name: 'probe_unknown_endpoint_total',
    help: 'Outbound requests whose path is not in the canonical baseline',
    labelNames: ['path'],
    registers: [registry],
  })
  rewriteMismatch = new Counter({
    name: 'probe_rewrite_mismatch_total',
    help: 'Hash-field values that do not match canonical (rewrite rule failed)',
    labelNames: ['path', 'field'],
    registers: [registry],
  })
  bodySkipped = new Counter({
    name: 'probe_body_skipped_total',
    help: 'Bodies the probe could not introspect',
    labelNames: ['path', 'reason'],
    registers: [registry],
  })
  bufferDropped = new Counter({
    name: 'probe_buffer_dropped_total',
    help: 'Samples dropped due to ring buffer overflow',
    labelNames: ['session_id'],
    registers: [registry],
  })
}

buildCounters()

export function resetMetrics(): void {
  registry = new Registry()
  buildCounters()
}

export function incRequest(path: string): void {
  requests.inc({ path })
}
export function incUnknownField(path: string, field: string, location: 'body' | 'header'): void {
  unknownFields.inc({ path, field, location })
}
export function incUnknownEndpoint(path: string): void {
  unknownEndpoint.inc({ path })
}
export function incRewriteMismatch(path: string, field: string): void {
  rewriteMismatch.inc({ path, field })
}
export function incBodySkipped(path: string, reason: string): void {
  bodySkipped.inc({ path, reason })
}
export function incBufferDropped(sessionId: string): void {
  bufferDropped.inc({ session_id: sessionId })
}

export async function getMetricsText(): Promise<string> {
  return registry.metrics()
}
