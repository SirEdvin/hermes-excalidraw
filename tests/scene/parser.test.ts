import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { parseScene } from '../../src/scene.ts'
const text = readFileSync('examples/architecture.excalidraw', 'utf8')
const scene = JSON.parse(text)
const shape = scene.elements[0]
const parse = (patch = {}) => parseScene(JSON.stringify({ ...scene, ...patch }))
test('sample includes every supported primitive and PNG', () => {
  const safe = parse()
  for (const kind of [
    'rectangle',
    'ellipse',
    'diamond',
    'text',
    'arrow',
    'frame',
    'freedraw',
    'line',
    'image',
  ])
    assert.ok(
      safe.elements.some((e) => e.type === kind),
      kind,
    )
  assert.ok(Object.values(safe.files)[0].dataURL.startsWith('data:image/png;base64,'))
  assert.equal(parse({ elements: [] }).elements.length, 0)
  assert.equal(parse({ elements: [{ ...shape, isDeleted: true }] }).elements.length, 0)
})
test('bad JSON, structure, budgets and untrusted fields', () => {
  for (const s of ['null', '{}', '[', 'bad', text.slice(0, -3), ' '.repeat(4194305)])
    assert.throws(() => parseScene(s))
  for (const patch of [
    { type: 'other' },
    { elements: Array(2001).fill(shape) },
    { elements: [null] },
    { elements: [shape, shape] },
    { elements: [{ ...shape, x: 1e90 }] },
    { elements: [{ ...shape, type: 'embeddable' }] },
    { elements: [{ ...shape, type: 'iframe' }] },
    { elements: [{ ...shape, type: 'line', points: [] }] },
    { files: { fake: { dataURL: 'https://invalid.example/test' } } },
    { files: {} },
    { files: { a: { mimeType: 'image/png', dataURL: 'data:image/png;base64,AAAA' } } },
  ])
    assert.throws(() => parse(patch))
  const png = scene.files.mark
  const bytes = Buffer.from(png.dataURL.slice(22), 'base64')
  bytes.writeUInt32BE(5000, 16)
  assert.throws(() =>
    parse({ files: { mark: { ...png, dataURL: 'data:image/png;base64,' + bytes.toString('base64') } } }),
  )
  const safe = parse({
    appState: { name: 'untrusted' },
    elements: [{ ...shape, link: 'javascript:alert(1)', customData: { url: 'https://invalid.example' } }],
  })
  assert.ok(!/untrusted|javascript|invalid.example/.test(JSON.stringify(safe)))
})

test('group selection survives a round trip, bad IDs never reach editor', () => {
  const grouped = { ...shape, groupIds: ['cookie'] }
  assert.deepEqual(parse({ elements: [grouped] }).elements[0].groupIds, ['cookie'])
  assert.throws(() => parse({ elements: [{ ...grouped, groupIds: ['__proto__'] }] }))
})
