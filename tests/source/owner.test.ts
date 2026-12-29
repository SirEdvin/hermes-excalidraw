import test from 'node:test'
import assert from 'node:assert/strict'
import { canRead, directive } from '../../src/source.ts'

const source = '::excalidraw{id="0123456789abcdef0123456789abcdef"}'
const attrs = { id: '0123456789abcdef0123456789abcdef' }
test('only settled directives with known exact attributes', () => {
  assert.equal(directive({ source, attrs, streaming: false }), attrs.id)
  for (const props of [
    { streaming: true },
    { attrs: { id: '../x' }, source: '::excalidraw{id="../x"}' },
    { attrs: { file: 'old.excalidraw' }, source: '::excalidraw{file="old.excalidraw"}' },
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

test('editing requires the precise settled opt-in', () => {
  const edit = {
    attrs: { ...attrs, editable: 'true' },
    source: source.slice(0, -1) + ' editable="true"}',
    streaming: false,
  }
  assert.equal(directive(edit), attrs.id)
  assert.equal(directive({ ...edit, streaming: true }), null)
  assert.equal(directive({ ...edit, attrs }), null)
  assert.equal(directive({ ...edit, source }), null)
  assert.equal(directive({ ...edit, attrs: { ...edit.attrs, extra: 'true' } }), null)
})
