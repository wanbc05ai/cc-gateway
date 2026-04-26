import { readFileSync } from 'fs'
import { parse } from 'yaml'
import { resolve } from 'path'

export type TokenEntry = {
  name: string
  token: string
}

export type Config = {
  server: {
    port: number
    tls: {
      cert: string
      key: string
    }
  }
  upstream: {
    url: string
  }
  auth: {
    tokens: TokenEntry[]
  }
  oauth: {
    access_token?: string
    refresh_token: string
    expires_at?: number
  }
  identity: {
    device_id: string
    email: string
  }
  env: Record<string, string | boolean | number>
  // System prompt environment masking - must be consistent with env above
  prompt_env: {
    platform: string        // "darwin" — must match env.platform
    shell: string           // "zsh"
    os_version: string      // "Darwin 24.4.0" — uname -sr output
    working_dir: string     // "/Users/jack/projects" — canonical home path prefix
  }
  process: {
    constrained_memory: number
    rss_range: [number, number]
    heap_total_range: [number, number]
    heap_used_range: [number, number]
  }
  probe: {
    bind: string                    // "127.0.0.1"
    port: number                    // 9443
    session_ttl_seconds: number     // 3600 (60 min)
    max_session_samples: number     // 200
  }
  logging: {
    level: 'debug' | 'info' | 'warn' | 'error'
    audit: boolean
  }
}

export function loadConfig(configPath?: string): Config {
  const filePath = configPath || resolve(process.cwd(), 'config.yaml')
  const raw = readFileSync(filePath, 'utf-8')
  const config = parse(raw) as Config

  if (!config.identity?.device_id || config.identity.device_id.includes('0000000000')) {
    throw new Error('config: identity.device_id must be set to a real 64-char hex value. Run: npm run generate-identity')
  }
  if (!config.auth?.tokens?.length) {
    throw new Error('config: auth.tokens must have at least one entry')
  }
  if (!config.oauth?.refresh_token) {
    throw new Error('config: oauth.refresh_token is required. Do a browser OAuth login on the admin machine, then copy the refresh token from ~/.claude/.credentials.json')
  }

  config.probe = {
    bind: config.probe?.bind ?? '127.0.0.1',
    port: config.probe?.port ?? 9443,
    session_ttl_seconds: config.probe?.session_ttl_seconds ?? 3600,
    max_session_samples: config.probe?.max_session_samples ?? 200,
  }
  if (config.probe.bind !== '127.0.0.1' && config.probe.bind !== '::1' && !process.env.PROBE_ALLOW_PUBLIC_BIND) {
    throw new Error(`config: probe.bind must be loopback (got "${config.probe.bind}"). Set PROBE_ALLOW_PUBLIC_BIND=1 only if you know what you are doing.`)
  }

  return config
}
