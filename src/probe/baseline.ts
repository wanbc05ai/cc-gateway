export type EndpointCanonical = {
  bodyPaths: Set<string>      // e.g. "metadata.user_id.device_id", "messages[].role"
  headers: Set<string>        // lower-cased header names
  hashFields: Set<string>     // subset of bodyPaths whose post-rewrite value should hash to canonical
}

const make = (
  bodyPaths: string[],
  headers: string[],
  hashFields: string[],
): EndpointCanonical => ({
  bodyPaths: new Set(bodyPaths),
  headers: new Set(headers.map(h => h.toLowerCase())),
  hashFields: new Set(hashFields),
})

// Key format: "METHOD /path" — query strings stripped before lookup.
export const Canonical: Map<string, EndpointCanonical> = new Map([
  ['POST /v1/messages', make(
    [
      'model',
      'max_tokens',
      'temperature',
      'system',
      'system[].type',
      'system[].text',
      'system[].cache_control',
      'system[].cache_control.type',
      'messages',
      'messages[].role',
      'messages[].content',
      'messages[].content[].type',
      'messages[].content[].text',
      'messages[].content[].cache_control',
      'tools',
      'tools[].name',
      'tools[].description',
      'tools[].input_schema',
      'tool_choice',
      'tool_choice.type',
      'stream',
      'metadata',
      'metadata.user_id',
      'metadata.user_id.device_id',
      'metadata.user_id.account_uuid',
      'metadata.user_id.session_id',
    ],
    [
      'authorization',
      'x-api-key',
      'anthropic-version',
      'anthropic-beta',
      'content-type',
      'user-agent',
      'accept',
      'accept-encoding',
      'connection',
    ],
    [
      'metadata.user_id.device_id',
    ],
  )],
  ['POST /api/event_logging/batch', make(
    [
      'events',
      'events[].event_type',
      'events[].timestamp',
      'events[].event_data',
      'events[].event_data.identity',
      'events[].event_data.identity.device_id',
      'events[].event_data.env',
      'events[].event_data.process',
      'events[].event_data.additional_metadata',
    ],
    ['authorization', 'x-api-key', 'anthropic-version', 'content-type', 'user-agent'],
    ['events[].event_data.identity.device_id'],
  )],
  ['GET /v1/policy_limits', make(
    [],  // empty body for GET
    ['authorization', 'x-api-key', 'anthropic-version', 'user-agent', 'accept'],
    [],
  )],
  ['GET /v1/settings', make(
    [],
    ['authorization', 'x-api-key', 'anthropic-version', 'user-agent', 'accept'],
    [],
  )],
])

export function lookupCanonical(method: string, urlPath: string): EndpointCanonical | null {
  const pathOnly = urlPath.split('?')[0]
  return Canonical.get(`${method.toUpperCase()} ${pathOnly}`) ?? null
}

export function validateBaseline(map: Map<string, EndpointCanonical>): void {
  if (map.size === 0) {
    throw new Error('probe: baseline is empty — refusing to start as silent observer')
  }
  for (const [key, entry] of map) {
    if (entry.bodyPaths.size === 0 && entry.headers.size === 0) {
      throw new Error(`probe: baseline entry "${key}" has no bodyPaths and no headers`)
    }
  }
}
