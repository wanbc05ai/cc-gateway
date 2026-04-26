/**
 * Walk a JSON value and produce the set of dotted path strings present.
 * Arrays collapse to `[]` notation: `messages[].role`.
 * Only keys are recorded; values are ignored.
 */
export function walkBodyPaths(value: unknown): Set<string> {
  const out = new Set<string>()
  if (value === null || typeof value !== 'object') return out
  walk(value, '', out)
  return out
}

function walk(value: unknown, prefix: string, out: Set<string>): void {
  if (Array.isArray(value)) {
    const arrayPath = prefix + '[]'
    out.add(arrayPath)
    for (const item of value) {
      if (item !== null && typeof item === 'object') {
        if (Array.isArray(item)) walk(item, arrayPath, out)
        else walkObject(item as Record<string, unknown>, arrayPath, out)
      }
    }
    return
  }
  if (value !== null && typeof value === 'object') {
    walkObject(value as Record<string, unknown>, prefix, out)
  }
}

function walkObject(obj: Record<string, unknown>, prefix: string, out: Set<string>): void {
  for (const key of Object.keys(obj)) {
    const path = prefix ? `${prefix}.${key}` : key
    out.add(path)
    const v = obj[key]
    if (v !== null && typeof v === 'object') {
      walk(v, path, out)
    }
  }
}
