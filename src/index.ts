import { loadConfig } from './config.js'
import { setLogLevel, log } from './logger.js'
import { initOAuth } from './oauth.js'
import { startProxy } from './proxy.js'
import { startProbeServer, Canonical, validateBaseline } from './probe/index.js'

const configPath = process.argv[2]

try {
  const config = loadConfig(configPath)
  setLogLevel(config.logging.level)

  log('info', 'CC Gateway starting...')

  // Initialize OAuth — uses existing access token if valid, only refreshes when expired
  await initOAuth(config.oauth)

  startProxy(config)
  validateBaseline(Canonical)
  startProbeServer({
    bind: config.probe.bind,
    port: config.probe.port,
    ttlSeconds: config.probe.session_ttl_seconds,
    maxSamples: config.probe.max_session_samples,
  })
} catch (err) {
  console.error(`Fatal: ${err instanceof Error ? err.message : err}`)
  process.exit(1)
}
