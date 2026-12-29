import test from 'node:test'
import assert from 'node:assert/strict'
import { canRead, directive } from '../../src/source.ts'

const source = '::excalidraw{file="docs/architecture.excalidraw"}'
const attrs = { file: 'docs/architecture.excalidraw' }
test('only settled directives with known exact attributes', () => {
  assert.equal(directive({ source, attrs, streaming: false }), attrs.file)
  for (const props of [
    { streaming: true },
    { source: '' },
    { attrs: { ...attrs, root: '/' } },
    { attrs: {} },
    { source: 'prose ' + source },
  ]) {
    assert.equal(directive({ source, attrs, streaming: false, ...props }), null)
  }
})
test('reject missing owners, inactive tiles, late results and route ABA', () => {
  const start = { id: 'one', profile: 'default', connectionId: 'local', epoch: 3 }
  assert.ok(canRead(start, start))
  for (const change of [
    { id: null },
    { id: 'two' },
    { connectionId: '' },
    { profile: 'other' },
    { connectionId: 'remote' },
    { epoch: 5 },
  ]) {
    assert.ok(!canRead(start, { ...start, ...change }))
  }
  assert.ok(!canRead({ ...start, profile: '' }, { ...start, profile: '' }))
})
