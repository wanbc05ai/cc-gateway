export type DiffResult = {
  known: Set<string>
  unknown: Set<string>
}

/**
 * Pure set difference. `known` ⊆ observed ∩ baseline. `unknown` = observed \ baseline.
 */
export function diffAgainstBaseline(observed: Set<string>, baseline: Set<string>): DiffResult {
  const known = new Set<string>()
  const unknown = new Set<string>()
  for (const item of observed) {
    if (baseline.has(item)) known.add(item)
    else unknown.add(item)
  }
  return { known, unknown }
}
