import { SessionStore, type Sample } from './session.js'
import { lookupCanonical, type EndpointCanonical } from './baseline.js'
import { buildSample } from './sample.js'
import {
  incRequest,
  incUnknownField,
  incUnknownEndpoint,
  incRewriteMismatch,
  incBodySkipped,
} from './metrics.js'

let sessionStore: SessionStore | null = null

export function initProbe(opts: { ttlMs: number; maxSamples: number }): void {
  sessionStore = new SessionStore(opts)
}

export function getSessionStore(): SessionStore {
  if (!sessionStore) initProbe({ ttlMs: 60 * 60 * 1000, maxSamples: 200 })
  return sessionStore!
}

export type RecordRequestInput = {
  method: string
  path: string
  preBody?: unknown
  postBody: unknown
  postHeaders: Record<string, string | string[] | undefined>
  bodyParseError?: string  // set if body could not be parsed as JSON
}

/** Called by proxy hook for every outbound request after rewriting. */
export function recordRequest(input: RecordRequestInput): void {
  const { method, path, preBody, postBody, postHeaders, bodyParseError } = input
  const pathKey = `${method.toUpperCase()} ${path.split('?')[0]}`

  // Always-on metrics
  incRequest(pathKey)

  if (bodyParseError) {
    incBodySkipped(pathKey, bodyParseError)
  }

  const baseline: EndpointCanonical | null = lookupCanonical(method, path)
  if (!baseline) {
    incUnknownEndpoint(pathKey)
  }

  const sample: Sample = buildSample({
    method, path, preBody, postBody, postHeaders, baseline,
  })

  for (const f of sample.body.fields_unknown) incUnknownField(pathKey, f, 'body')
  for (const f of sample.headers.unknown) incUnknownField(pathKey, f, 'header')

  // Rewrite-mismatch detection: a hashField present in pre and post should differ if rewriter is working.
  // If pre and post hashes are EQUAL on a hashField, the rewriter likely didn't fire.
  if (sample.rewrite_audit) {
    for (const [field, { pre, post }] of Object.entries(sample.rewrite_audit)) {
      if (pre !== '(absent)' && pre === post) {
        incRewriteMismatch(pathKey, field)
      }
    }
  }

  // Armed-mode fan-out (only if at least one session active)
  const store = getSessionStore()
  if (store.any()) {
    store.appendToAll(sample)
  }
}

export { startProbeServer } from './server.js'
export { getMetricsText } from './metrics.js'
export { Canonical, validateBaseline } from './baseline.js'
