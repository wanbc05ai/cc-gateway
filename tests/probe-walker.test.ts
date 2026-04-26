import { strict as assert } from 'assert'
import { walkBodyPaths } from '../src/probe/walker.js'

let passed = 0, failed = 0
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ✓ ${name}`) }
  catch (err) { failed++; console.log(`  ✗ ${name}\n    ${err}`) }
}

function setEq(a: Set<string>, expected: string[]) {
  const actual = [...a].sort()
  const exp = [...expected].sort()
  assert.deepEqual(actual, exp)
}

test('walks flat object', () => {
  const paths = walkBodyPaths({ a: 1, b: 'x' })
  setEq(paths, ['a', 'b'])
})

test('walks nested object', () => {
  const paths = walkBodyPaths({ metadata: { user_id: { device_id: 'x' } } })
  setEq(paths, ['metadata', 'metadata.user_id', 'metadata.user_id.device_id'])
})

test('collapses arrays to [] notation', () => {
  const paths = walkBodyPaths({ messages: [{ role: 'user', content: 'hi' }, { role: 'assistant' }] })
  setEq(paths, ['messages', 'messages[]', 'messages[].role', 'messages[].content'])
})

test('handles arrays of arrays', () => {
  const paths = walkBodyPaths({ matrix: [[1, 2], [3, 4]] })
  setEq(paths, ['matrix', 'matrix[]', 'matrix[][]'])
})

test('walks array of objects with nested objects', () => {
  const paths = walkBodyPaths({
    messages: [{ content: [{ type: 'text', text: 'hi' }] }],
  })
  setEq(paths, [
    'messages', 'messages[]', 'messages[].content',
    'messages[].content[]', 'messages[].content[].type', 'messages[].content[].text',
  ])
})

test('null and undefined values still record key', () => {
  const paths = walkBodyPaths({ a: null, b: undefined, c: 0 })
  setEq(paths, ['a', 'b', 'c'])
})

test('empty object returns empty set', () => {
  const paths = walkBodyPaths({})
  setEq(paths, [])
})

test('non-object input returns empty set', () => {
  setEq(walkBodyPaths(null), [])
  setEq(walkBodyPaths('string'), [])
  setEq(walkBodyPaths(42), [])
})

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed > 0 ? 1 : 0)
