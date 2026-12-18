import assert from 'node:assert/strict'
import test from 'node:test'
import { compile, sample } from '../dist/index.js'
import { openDocument } from '../dist/saved.js'
import { norm, sub } from '../dist/math.js'
const run = (...steps) =>
  compile({
    format: 'fold-instructions',
    version: '0.1',
    profile: 'compound',
    title: 'Test',
    sheet: { sizeMm: 200, up: 'inside', inside: '#000000', outside: '#ff0000' },
    steps: steps.map((s, i) => ({ id: 's' + i, text: 'Fold', ...s })),
  })
const near = (p, q) => assert.ok(norm(sub(p, q)) < 1e-7)
for (const op of ['kiteBase', 'fishBase', 'waterbombBase']) {
  test(op + ' preserves material and lands on the expected landmarks', () => {
    const { lesson, report } = run({ op })
    const {
      meshes: [mesh],
      operations,
    } = openDocument(JSON.stringify(lesson)).lesson.geometry
    assert.ok(report.metrics.strain.value < 1e-8)
    const m = operations.at(-1),
      end = sample(mesh, m, 1)
    const w = 100 * (Math.SQRT2 - 1)
    if (op === 'kiteBase') {
      near(end[1], [w, w, 0])
      near(end[3], end[1])
    } else if (op === 'fishBase') {
      near(end[0], [w, -w, 0])
      near(end[2], [-w, w, 0])
      const manual = run({ op: 'rabbitEar', tip: 'sw' }, { op: 'rabbitEar', tip: 'ne' }).lesson
        .geometry
      assert.deepEqual(mesh, manual.meshes[0])
      assert.deepEqual(end, sample(mesh, manual.operations[1], 1))
    } else {
      near(end[0], [-100, -100, 0])
      near(end[3], end[0])
      near(end[1], [100, -100, 0])
      near(end[2], end[1])
      assert.ok(end.some((p) => norm(p) < 1e-8))
    }
    for (const t of [0.2, 0.75, 0.5, 0.2]) {
      const pose = sample(mesh, m, t)
      for (const { vertices } of mesh.faces)
        for (const i of vertices)
          for (const j of vertices)
            assert.ok(Math.abs(norm(sub(pose[i], pose[j])) - norm(sub(end[i], end[j]))) < 1e-7)
    }
  })
}
test('rabbit ears select a free corner and reject repeated material or an invalid linkage', () => {
  for (const tip of ['sw', 'se', 'ne', 'nw']) {
    const step = { op: 'rabbitEar', tip }
    const { lesson } = run(step)
    const m = lesson.geometry.operations[0]
    assert.deepEqual(new Set(m.creases.map((c) => c.assignment)), new Set(['valley', 'mountain']))
    assert.throws(() => run(step, step), { code: 'E_TRAPPED', step: 's1' })
    m.ratio *= 2
    assert.throws(() => openDocument(JSON.stringify(lesson)), { code: 'E_LESSON' })
  }
})

test('a return pleat needs an active fold and keeps other material still', () => {
  const step = { op: 'fold', from: 'west', to: 'center', layers: 'previous' }
  assert.throws(() => run(step), { code: 'E_REF', path: '/steps/0/layers' })
  assert.throws(() => run({ op: 'fold', from: 'east', to: 'center' }, step), {
    code: 'E_REF',
    path: '/steps/1/from',
  })
})
test('four petal lifts bind to distinct edge tips and close to a frog base', () => {
  const { lesson } = run({ op: 'frogBase' })
  const {
    meshes: [mesh],
    operations,
  } = openDocument(JSON.stringify(lesson)).lesson.geometry
  assert.equal(operations.length, 6)
  const end = sample(mesh, operations.at(-1), 1)
  const raised = 100 * (1 - Math.SQRT2)
  for (let j = 0; j < 4; j++) {
    const op = operations[j + 1]
    assert.equal(op.creases.length, 6)
    const i = mesh.vertices.findIndex(
      (v) =>
        Math.hypot(
          v.uvMm[0] - 100 * Math.cos((j * Math.PI) / 2),
          v.uvMm[1] - 100 * Math.sin((j * Math.PI) / 2),
        ) < 1e-7,
    )
    near(end[i], [0, raised, 0])
    const half = sample(mesh, op, 0.5),
      lift = sample(mesh, op, 0.75)
    near(half[i], [0, -100, 0])
    assert.ok(lift[i][2] > 29)
    for (let k = 0; k < 4; k++) near(lift[k], [0, -100 * Math.SQRT2, 0])
    assert.deepEqual(sample(mesh, op, 0.5), half)
  }
  assert.ok(end.every((p) => Math.abs(p[2]) < 1e-8))
})
test('fan petals may be selected in a different order, once per exposed pair', () => {
  const base = { op: 'fanBase' }
  const petals = ['south', 'east', 'west', 'north'].map((tip) => ({
    op: 'petalFold',
    target: 's0.' + tip,
  }))
  const { report } = run(base, ...petals, { op: 'closeFan' })
  assert.deepEqual(report.points['s1.tip'], [0.5, 0])
  assert.throws(() => run(base, petals[0], petals[0]), { code: 'E_REF', step: 's2' })
  assert.throws(() => run(base, petals[0], { op: 'closeFan' }), { code: 'E_SUBSET', step: 's2' })
})
