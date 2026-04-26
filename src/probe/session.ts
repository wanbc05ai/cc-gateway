import { randomBytes } from 'crypto'
import { incBufferDropped } from './metrics.js'

export type Sample = {
  ts: string
  path: string
  endpoint_known: boolean
  body: {
    fields_known: string[]
    fields_unknown: string[]
    fields_lengths: Record<string, number>
    hash_values: Record<string, string>
  }
  headers: {
    known: string[]
    unknown: string[]
  }
  rewrite_audit?: Record<string, { pre: string; post: string }>
}

export type Session = {
  id: string
  started_at: string
  stopped_at?: string
  expires_at: string
  samples: Sample[]
}

export type StopSummary = {
  id: string
  started_at: string
  stopped_at: string
  sample_count: number
  unknown_field_count: number
  unknown_endpoint_count: number
}

export type SessionStoreOptions = {
  ttlMs: number
  maxSamples: number
}

export class SessionStore {
  private sessions = new Map<string, Session>()
  constructor(private opts: SessionStoreOptions) {}

  create(): Session {
    const id = randomBytes(8).toString('hex')
    const now = Date.now()
    const session: Session = {
      id,
      started_at: new Date(now).toISOString(),
      expires_at: new Date(now + this.opts.ttlMs).toISOString(),
      samples: [],
    }
    this.sessions.set(id, session)
    return session
  }

  get(id: string): Session | undefined {
    return this.sessions.get(id)
  }

  list(): Session[] {
    return [...this.sessions.values()]
  }

  any(): boolean {
    for (const s of this.sessions.values()) if (!s.stopped_at) return true
    return false
  }

  append(id: string, sample: Sample): void {
    const s = this.sessions.get(id)
    if (!s || s.stopped_at) return
    if (s.samples.length >= this.opts.maxSamples) {
      s.samples.shift()
      incBufferDropped(id)
    }
    s.samples.push(sample)
  }

  /** Append to all active sessions. Used by hook code to fan out. */
  appendToAll(sample: Sample): void {
    for (const [id, s] of this.sessions) {
      if (s.stopped_at) continue
      this.append(id, sample)
    }
  }

  stop(id: string): StopSummary | undefined {
    const s = this.sessions.get(id)
    if (!s) return undefined
    if (!s.stopped_at) s.stopped_at = new Date().toISOString()
    let unknownFields = 0
    let unknownEndpoints = 0
    for (const sample of s.samples) {
      unknownFields += (sample.body?.fields_unknown?.length ?? 0) + (sample.headers?.unknown?.length ?? 0)
      if (!sample.endpoint_known) unknownEndpoints++
    }
    return {
      id: s.id,
      started_at: s.started_at,
      stopped_at: s.stopped_at,
      sample_count: s.samples.length,
      unknown_field_count: unknownFields,
      unknown_endpoint_count: unknownEndpoints,
    }
  }

  reapExpired(): void {
    const now = Date.now()
    for (const s of this.sessions.values()) {
      if (s.stopped_at) continue
      if (Date.parse(s.expires_at) <= now) {
        s.stopped_at = new Date().toISOString()
      }
    }
  }
}
