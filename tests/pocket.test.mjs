import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, sample } from '../dist/index.js'
import { openDocument } from '../dist/saved.js'
import { norm, sub } from '../dist/math.js'
const source = (name) => JSON.parse(readFileSync('examples/' + name + '.instructions.json'))
for (const [from, to, tip, opposite] of [
  ['south', 'north', 'east', 'west'],
  ['sw', 'ne', 'se', 'nw'],
  ['east', 'west', 'south', 'north'],
]) {
  test('reverse at either end of ' + from + ' to ' + to, () => {
    for (const end of [tip, opposite]) {
      const doc = source('reverse')
      Object.assign(doc.steps[0], { from, to })
      Object.assign(doc.steps[1], { tip: end, at: 0.35, angleDeg: 100 })
      const { lesson, report } = compile(doc)
      assert.ok(report.packets['pocket.packet'].length)
      const saved = openDocument(JSON.stringify(lesson))
      assert.ok(saved.report.metrics.angleDeg.value < 1e-7)
      const {
        meshes: [mesh],
        operations,
      } = saved.lesson.geometry
      const m = operations[1]
      const [u, v] = report.points[end]
      const i = mesh.vertices.findIndex(
        ({ uvMm: [x, y] }) => Math.hypot(x - 150 * (u - 0.5), y - 150 * (v - 0.5)) < 1e-7,
      )
      for (const t of [0, 0.5, 1, 0.25]) {
        const p = sample(mesh, m, t)
        const root = m.frame.origin
        assert.ok(
          Math.abs(norm(sub(p[i], root)) - 0.65 * Math.hypot(150 * (u - 0.5), 150 * (v - 0.5))) <
            1e-7,
        )
      }
    }
  })
}
test('squash rotates with both walls and rejects a malformed replay frame', () => {
  const d = source('squash')
  Object.assign(d.steps[0], { from: 'west', to: 'east' })
  Object.assign(d.steps[1], { from: 'south', to: 'north' })
  const { lesson } = compile(d)
  const {
    meshes: [mesh],
    operations,
  } = openDocument(JSON.stringify(lesson)).lesson.geometry
  assert.deepEqual(sample(mesh, operations[2], 1)[1], [75, -75, 0])
  lesson.geometry.operations[2].frame.x = [0, 0, 0]
  assert.throws(() => openDocument(JSON.stringify(lesson)), { code: 'E_LESSON' })
})
test('reject a tip away from the actual spine', () => {
  const d = source('reverse')
  d.steps[1].tip = 'ne'
  assert.throws(() => compile(d), { code: 'E_REF', path: '/steps/1/tip' })
})

test('the four-ply sink inverts a closed diamond between the covers', () => {
  const doc = source('squash')
  doc.steps[2] = {
    id: 'sink',
    op: 'sinkFold',
    target: 'pocket.flap',
    at: 0.4,
    text: 'Sink the enclosed point.',
  }
  const { lesson } = compile(doc)
  const {
    operations,
    meshes: [mesh],
  } = openDocument(JSON.stringify(lesson)).lesson.geometry
  const op = operations.at(-1)
  const centre = mesh.vertices.findIndex((v) => Math.hypot(...v.uvMm) < 1e-8)
  assert.equal(op.creases.length, 4)
  for (const mark of op.creases)
    for (const [x, y] of mark.segmentMm) assert.ok(Math.abs(Math.abs(x) + Math.abs(y) - 30) < 1e-7)
  const end = sample(mesh, op, 1)
  assert.ok(norm(sub(end[centre], [-30, 30, 0])) < 1e-7)
  assert.ok(sample(mesh, op, 0.5)[1][2] > 74)
  for (let i = 0; i < 4; i++) assert.ok(norm(sub(end[i], op.startPositionsMm[i])) < 1e-7)
  const ranks = mesh.faces.flatMap((f, i) =>
    f.vertices.includes(centre) ? [op.endLayerHint.ranks[i]] : [],
  )
  assert.equal(new Set(ranks).size, 4)
  assert.ok(
    Math.min(...ranks) > Math.min(...op.endLayerHint.ranks) &&
      Math.max(...ranks) < Math.max(...op.endLayerHint.ranks),
  )
  doc.steps[2].target = 'double.flap'
  assert.throws(() => compile(doc), { code: 'E_REF', step: 'sink' })
})

test('swivels use the half-fold axis and a four-ray linkage', () => {
  for (const angleDeg of [10, 45, 80]) {
    const doc = source('reverse')
    doc.steps[1] = {
      id: 'turn',
      op: 'swivelFold',
      angleDeg,
      target: 'pocket.flap',
      text: 'Swivel.',
    }
    const { lesson, report } = compile(doc)
    const {
      operations,
      meshes: [mesh],
    } = openDocument(JSON.stringify(lesson)).lesson.geometry
    const m = operations.at(-1)
    assert.equal(m.joint, 'vertex')
    assert.equal(report.sourceMap.at(-2).parent, 'turn')
    assert.ok(sample(mesh, m, 0.5).some((p) => p[2] > 10))
    assert.ok(sample(mesh, m, 1).every((p) => Math.abs(p[2]) < 1e-7))
    assert.ok(report.metrics.strain.value < 1e-8)
  }
})
