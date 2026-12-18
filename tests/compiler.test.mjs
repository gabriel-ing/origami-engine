import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { compile, parse, sample } from '../dist/index.js'
const read = (name) => readFileSync('examples/' + name + '.instructions.json', 'utf8')
const doc = parse(read('diagonals'))
test('spec, source and generated fixture agree; compile is pure and deterministic', () => {
  const copy = structuredClone(doc)
  assert.deepEqual(
    doc,
    JSON.parse(
      readFileSync('SPEC.md', 'utf8').split('\x60\x60\x60json')[1].split('\x60\x60\x60')[0],
    ),
  )
  const a = compile(doc)
  assert.deepEqual(a, compile(read('diagonals')))
  assert.deepEqual(doc, copy)
  assert.equal(
    JSON.stringify(a.lesson),
    readFileSync('examples/diagonals.fold.json', 'utf8').trim(),
  )
})
test('both directions and surface assignments through turnover and inverse', () => {
  for (const [from, to] of [
    ['nw', 'se'],
    ['se', 'nw'],
    ['ne', 'sw'],
    ['sw', 'ne'],
  ])
    for (const direction of ['valley', 'mountain']) {
      const x = structuredClone(doc)
      Object.assign(x.steps[0], { from, to, direction })
      const { lesson } = compile(x)
      const [first, open, flip, last] = lesson.geometry.operations
      assert.equal(first.creases[0].assignment, direction)
      assert.equal(last.creases[0].assignment, 'mountain')
      assert.equal(lesson.metadata.materialOutside, 'B')
      assert.deepEqual(first.endLayerHint, open.startLayerHint)
      assert.deepEqual(first.startPositionsMm, flip.startPositionsMm)
      assert.equal(first.angleDeg, -open.angleDeg)
      assert.deepEqual(lesson.instructions.steps[1].runs, [])
      assert.deepEqual(
        new Set(first.endLayerHint.ranks),
        new Set([0, direction === 'valley' ? 1 : -1]),
      )
    }
})
test('identical pigments preserve material mapping', () => {
  const x = structuredClone(doc)
  x.sheet.inside = x.sheet.outside
  x.sheet.up = 'outside'
  const { lesson } = compile(x)
  assert.equal(lesson.metadata.materialOutside, 'A')
  assert.deepEqual(lesson.geometry, compile(doc).lesson.geometry)
})
test('strict schema, duplicate decoded keys, invalid operations and names', () => {
  for (const [index, change, code] of [
    [0, { to: 'nw' }, 'E_COINCIDENT'],
    [0, { to: 'future.tip' }, 'E_REF'],
    [0, { id: 'center' }, 'E_ID'],
    [1, { id: 'first' }, 'E_ID'],
    [2, { of: 'bad' }, 'E_UNDO'],
    [1, { durationMs: 1500 }],
    [0, { layres: 'all' }],
    [3, { axis: 'z' }],
    [0, { direction: 'up' }],
    [0, { op: 'noop' }],
    [0, { from: [Infinity, 0] }],
  ]) {
    const x = structuredClone(doc)
    Object.assign(x.steps[index], change)
    assert.throws(() => compile(x), { code: code ?? 'E_SCHEMA' })
  }
  assert.throws(
    () => compile(read('diagonals').replace('"title":', '"titl\\u0065":"x","title":')),
    { code: 'E_SCHEMA' },
  )
  const crane = parse(read('crane'))
  delete crane.profile
  assert.throws(() => compile(crane), { code: 'E_SCHEMA' })
})
for (const name of [
  'diagonals',
  'half',
  'dog',
  'envelope',
  'heart',
  'boat',
  'cone',
  'pencil',
  'fox',
  'tulip',
  'tree',
  'hat',
  'bauble',
  'gift',
  'stocking',
])
  test(name + ' scrubs both ways with shared seams', () => {
    const {
      lesson: {
        geometry: {
          operations,
          meshes: [mesh],
        },
      },
    } = compile(read(name))
    for (const [i, m] of operations.entries()) {
      const a = sample(mesh, m, 0.32)
      sample(mesh, m, 1)
      assert.deepEqual(a, sample(mesh, m, 0.32))
      if (operations[i + 1])
        sample(mesh, m, 1).forEach((p, k) =>
          assert.ok(
            Math.hypot(...p.map((v, j) => v - operations[i + 1].startPositionsMm[k][j])) < 1e-6,
          ),
        )
    }
  })
test('named material references track split history and inactive flaps', () => {
  const src = structuredClone(doc)
  Object.assign(src.steps[0], { from: 'topLeft', to: 'bottomRight' })
  const { report } = compile(src)
  assert.deepEqual(report.points['first.tip'], [0, 1])
  assert.equal(report.creases['first.crease'].length, 2)
  assert.ok(!report.flaps['first.flap'] && report.flaps['second.flap'].length > 0)
  assert.deepEqual(report.edges.south, ['sw', 'se'])
})
test('strict requests reject insufficient evidence or incompatible output', () => {
  assert.throws(() => compile(doc, { contact: 'continuous' }), { code: 'E_INDETERMINATE' })
  assert.throws(() => compile(read('bird'), { output: 'fold-spec' }), {
    code: 'E_LAYER_ENCODING',
    step: 'base',
    path: '/steps/0',
  })
  assert.equal(compile(doc, { output: 'fold-spec' }).lesson.format, 'fold-spec')
  assert.throws(() => compile({ ...doc, profile: 'unknown' }), { code: 'E_UNSUPPORTED_PROFILE' })
})

test('paper heart finishes flat with a central notch and two matching lobes', () => {
  const { lesson } = compile(read('heart'), { output: 'fold-spec' })
  const {
    meshes: [mesh],
    operations,
  } = lesson.geometry
  const pose = sample(mesh, operations.at(-1), 1)
  assert.ok(pose.every(([, , z]) => Math.abs(z) < 1e-7))
  // Outline landmarks in millimetres on the 200 mm sheet.
  for (const [x, y] of [
    [0, -30],
    [0, 40],
    [20, 60],
    [40, 60],
    [55, 45],
    [55, 25],
  ]) {
    for (const side of [-1, 1])
      assert.ok(pose.some(([u, v]) => Math.hypot(u - side * x, v - y) < 1e-7))
  }
})
