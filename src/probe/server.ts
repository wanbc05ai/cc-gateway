import { createServer, type IncomingMessage, type ServerResponse, type Server } from 'http'
import { getMetricsText } from './metrics.js'
import { Canonical } from './baseline.js'
import { initProbe, getSessionStore } from './index.js'
import { log } from '../logger.js'

export type ProbeServerOptions = {
  bind: string          // "127.0.0.1"
  port: number          // 9443
  ttlSeconds: number    // session TTL
  maxSamples: number    // ring buffer size per session
}

export function startProbeServer(opts: ProbeServerOptions): Server {
  initProbe({ ttlMs: opts.ttlSeconds * 1000, maxSamples: opts.maxSamples })

  // Periodic TTL reaper
  const reaper = setInterval(() => getSessionStore().reapExpired(), 5000)
  reaper.unref?.()

  const server = createServer(handle)
  server.listen(opts.port, opts.bind, () => {
    log('info', `Probe listener on http://${opts.bind}:${opts.port}`)
  })
  return server
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const path = req.url || '/'
  const method = req.method || 'GET'

  try {
    if (method === 'GET' && path === '/_probe/metrics') {
      const text = await getMetricsText()
      res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4' })
      res.end(text)
      return
    }

    if (method === 'GET' && path === '/_probe/baseline') {
      const endpoints: Record<string, { bodyPaths: string[]; headers: string[]; hashFields: string[] }> = {}
      for (const [key, val] of Canonical) {
        endpoints[key] = {
          bodyPaths: [...val.bodyPaths].sort(),
          headers: [...val.headers].sort(),
          hashFields: [...val.hashFields].sort(),
        }
      }
      json(res, 200, { endpoints })
      return
    }

    if (path === '/_probe/sessions' && method === 'POST') {
      const s = getSessionStore().create()
      json(res, 201, { session_id: s.id, started_at: s.started_at, expires_at: s.expires_at })
      return
    }

    if (path === '/_probe/sessions' && method === 'GET') {
      const sessions = getSessionStore().list().map(s => ({
        id: s.id,
        started_at: s.started_at,
        stopped_at: s.stopped_at ?? null,
        expires_at: s.expires_at,
        sample_count: s.samples.length,
      }))
      json(res, 200, { sessions })
      return
    }

    const sessionMatch = path.match(/^\/_probe\/sessions\/([a-f0-9]+)$/)
    if (sessionMatch) {
      const id = sessionMatch[1]
      if (method === 'GET') {
        const s = getSessionStore().get(id)
        if (!s) { json(res, 404, { error: 'session not found' }); return }
        json(res, 200, s)
        return
      }
      if (method === 'DELETE') {
        const summary = getSessionStore().stop(id)
        if (!summary) { json(res, 404, { error: 'session not found' }); return }
        json(res, 200, summary)
        return
      }
    }

    json(res, 404, { error: 'not found', path, method })
  } catch (err) {
    json(res, 500, { error: 'internal', detail: err instanceof Error ? err.message : String(err) })
  }
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(body))
}
