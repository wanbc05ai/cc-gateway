import { createHash } from 'crypto'
import type { EndpointCanonical } from './baseline.js'
import { walkBodyPaths } from './walker.js'
import { diffAgainstBaseline } from './diff.js'
import type { Sample } from './session.js'

export function hashValue(v: unknown): string {
  return createHash('sha256').update(String(v)).digest('hex').slice(0, 16)
}

export type BuildSampleInput = {
  method: string
  path: string
  preBody?: unknown
  postBody: unknown
  postHeaders: Record<string, string | string[] | undefined>
  baseline: EndpointCanonical | null
}

export function buildSample(input: BuildSampleInput): Sample {
  const { method, path, preBody, postBody, postHeaders, baseline } = input

  const observedBody = walkBodyPaths(postBody)
  const observedHeaders = new Set(
    Object.keys(postHeaders)
      .filter(k => postHeaders[k] !== undefined)
      .map(k => k.toLowerCase())
  )

  const bodyDiff = baseline
    ? diffAgainstBaseline(observedBody, baseline.bodyPaths)
    : { known: new Set<string>(), unknown: observedBody }
  const headerDiff = baseline
    ? diffAgainstBaseline(observedHeaders, baseline.headers)
    : { known: new Set<string>(), unknown: observedHeaders }

  const fieldLengths = collectLengths(postBody, '')

  const hashValues: Record<string, string> = {}
  if (baseline) {
    for (const field of baseline.hashFields) {
      const v = readFieldValue(postBody, field)
      if (v !== undefined) hashValues[field] = hashValue(v)
    }
  }

  let rewriteAudit: Sample['rewrite_audit']
  if (preBody !== undefined && baseline) {
    rewriteAudit = {}
    for (const field of baseline.hashFields) {
      const pre = readFieldValue(preBody, field)
      const post = readFieldValue(postBody, field)
      if (pre !== undefined || post !== undefined) {
        rewriteAudit[field] = {
          pre: pre === undefined ? '(absent)' : hashValue(pre),
          post: post === undefined ? '(absent)' : hashValue(post),
        }
      }
    }
  }

  return {
    ts: new Date().toISOString(),
    path: `${method.toUpperCase()} ${path.split('?')[0]}`,
    endpoint_known: baseline !== null,
    body: {
      fields_known: [...bodyDiff.known].sort(),
      fields_unknown: [...bodyDiff.unknown].sort(),
      fields_lengths: fieldLengths,
      hash_values: hashValues,
    },
    headers: {
      known: [...headerDiff.known].sort(),
      unknown: [...headerDiff.unknown].sort(),
    },
    ...(rewriteAudit ? { rewrite_audit: rewriteAudit } : {}),
  }
}

/** Recursively record string lengths at each leaf path. Numbers/bools/null skipped. */
function collectLengths(value: unknown, prefix: string, out: Record<string, number> = {}): Record<string, number> {
  if (typeof value === 'string') {
    if (prefix) out[prefix] = value.length
    return out
  }
  if (Array.isArray(value)) {
    const arrayPath = prefix + '[]'
    for (const item of value) collectLengths(item, arrayPath, out)
    return out
  }
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const path = prefix ? `${prefix}.${k}` : k
      collectLengths(v, path, out)
    }
  }
  return out
}

/** Read a value via dotted path. Arrays use first element. Returns undefined if missing. */
function readFieldValue(obj: unknown, path: string): unknown {
  const parts = path.split('.')
  let cur: unknown = obj
  for (const part of parts) {
    if (cur === null || cur === undefined) return undefined
    if (part.endsWith('[]')) {
      const key = part.slice(0, -2)
      cur = (cur as Record<string, unknown>)[key]
      if (Array.isArray(cur)) cur = cur[0]
      else return undefined
    } else if (Array.isArray(cur)) {
      cur = (cur[0] as Record<string, unknown> | undefined)?.[part]
    } else if (typeof cur === 'object') {
      cur = (cur as Record<string, unknown>)[part]
    } else {
      return undefined
    }
  }
  return cur
}
