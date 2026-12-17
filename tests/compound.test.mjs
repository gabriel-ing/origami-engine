import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, sample } from '../dist/index.js'
import { norm, sub } from '../dist/math.js'
const get = (name) => JSON.parse(readFileSync('examples/' + name + '.instructions.json'))
function verify(doc) {
  const result = compile(doc)
  const {
    operations,
    meshes: [mesh],
  } = result.lesson.geometry
  for (const [k, m] of operations.entries()) {
    if (m.kind !== 'coupled') continue
    for (let i = 0; i <= 80; i++) {
      const p = sample(mesh, m, i / 80)
      for (const f of mesh.faces)
        for (const a of f.vertices)
          for (const b of f.vertices) {
            const r = (j) => [...mesh.vertices[j].uvMm, 0]
            assert.ok(Math.abs(norm(sub(p[a], p[b])) - norm(sub(r(a), r(b)))) < 1e-8)
          }
      const boundary =
        i === 0 ? m.startPositionsMm : i === 80 ? operations[k + 1]?.startPositionsMm : null
      if (boundary) p.forEach((v, j) => assert.ok(norm(sub(v, boundary[j])) < 1e-8))
    }
  }
  return { operations, mesh, report: result.report }
}
test('symmetric pockets collapse, two distinct petals lift and survive turnover', () => {
  const { operations, mesh, report } = verify(get('bird'))
  const base = operations.find((m) => m.id === 'base')
  assert.equal(operations.length, 21)
  assert.ok(report.flaps['base.front'].length && report.flaps['base.back'].length)
  const p = sample(mesh, base, 1)
  for (let j = 0; j < 4; j++) assert.ok(norm(sub(p[j], [0, -150 / Math.SQRT2, 0])) < 1e-8)
  const mid = sample(mesh, base, 0.5)
  assert.ok(norm(sub(mid[0], mid[2])) > 50 && norm(sub(mid[1], mid[3])) > 50)
  const end = sample(mesh, operations.at(-1), 1)
  assert.ok(end[0][1] > 0 && end[2][1] > 0 && end[1][1] < 0 && end[3][1] < 0)
})
test('petal target must be accessible and expansion respects duration', () => {
  const d = get('bird')
  d.steps[1].target = 'base.back'
  assert.throws(() => compile(d), { code: 'E_TRAPPED' })
  d.steps[0].durationMs = 2000
  assert.throws(() => compile(d), { code: 'E_SCHEMA' })
})
for (const outside of [false, true])
  test(
    (outside ? 'outside' : 'inside') + ' reverse opens a real pocket and inverts the spine',
    () => {
      for (const angle of [45, 90, 135, 155]) {
        const doc = get('reverse')
        doc.steps[1].angleDeg = angle
        if (outside) doc.steps[1].op = 'outsideReverseFold'
        const { operations, mesh } = verify(doc),
          m = operations[1]
        const tip = mesh.vertices.findIndex((v) => v.uvMm[0] === 75 && v.uvMm[1] === 0)
        const east = (p) => p[1]
        const mid = sample(mesh, m, 0.5)
        assert.ok(mid[1][2] - mid[2][2] > 149)
        const end = sample(mesh, m, 1)
        const p = tip < 0 ? east(end).map((x, i) => (x + end[2][i]) / 2) : end[tip]
        assert.ok(
          Math.abs((Math.atan2(p[1], p[0]) * 180) / Math.PI - (outside ? -angle : angle)) < 1e-7,
        )
      }
    },
  )
test('squash opens the pocket, pins one diagonal and flattens the rim', () => {
  const { operations, mesh } = verify(get('squash'))
  const op = operations.at(-1)
  const p = sample(mesh, op, 0.5),
    q = sample(mesh, op, 1)
  assert.ok(p[2][2] > 70)
  assert.deepEqual(p[1], [-75, 75, 0])
  assert.deepEqual(q[2], [75, 75, 0])
  assert.ok(
    norm(sub(q[mesh.vertices.findIndex((v) => v.uvMm[0] === 75 && v.uvMm[1] === 0)], [0, 75, 0])) <
      1e-7,
  )
  assert.equal(op.creases.length, 2)
})
