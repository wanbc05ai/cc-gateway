import { strict as assert } from 'assert'
import { diffAgainstBaseline } from '../src/probe/diff.js'

let passed = 0, failed = 0
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ✓ ${name}`) }
  catch (err) { failed++; console.log(`  ✗ ${name}\n    ${err}`) }
}

test('all observed in baseline → all known', () => {
  const result = diffAgainstBaseline(new Set(['a', 'b']), new Set(['a', 'b', 'c']))
  assert.deepEqual([...result.known].sort(), ['a', 'b'])
  assert.deepEqual([...result.unknown], [])
})

test('observed not in baseline → unknown', () => {
  const result = diffAgainstBaseline(new Set(['a', 'x', 'y']), new Set(['a', 'b']))
  assert.deepEqual([...result.known], ['a'])
  assert.deepEqual([...result.unknown].sort(), ['x', 'y'])
})

test('empty observed → empty known/unknown', () => {
  const result = diffAgainstBaseline(new Set(), new Set(['a']))
  assert.equal(result.known.size, 0)
  assert.equal(result.unknown.size, 0)
})

test('empty baseline → all observed are unknown', () => {
  const result = diffAgainstBaseline(new Set(['a', 'b']), new Set())
  assert.equal(result.known.size, 0)
  assert.deepEqual([...result.unknown].sort(), ['a', 'b'])
})

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed > 0 ? 1 : 0)
