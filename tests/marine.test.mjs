import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { compile, sample } from '../dist/index.js'
import { openDocument } from '../dist/saved.js'
import { sub, norm } from '../dist/math.js'

const source = (name) => JSON.parse(readFileSync('examples/' + name + '.instructions.json'))
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' vs ' + b)
const diamond = ([x, y]) => [(x - y) / 150, (x + y) / 150]

for (const name of ['seahorse', 'hammerhead']) {
  test(name + ' preserves paper, fixed sectors and landmarks on saved replay', () => {
    const { lesson, report } = compile(source(name))
    const { lesson: saved } = openDocument(JSON.stringify(lesson))
    const {
      meshes: [mesh],
      operations,
    } = saved.geometry
    assert.equal(report.contact, 'sampled')
    assert.ok(report.metrics.strain.value < 1e-8)
    assert.ok(report.metrics.seamMm.value < 1e-7)
    assert.equal(JSON.stringify(saved), JSON.stringify(lesson))
    const at = (id, t) =>
      sample(
        mesh,
        operations.find((m) => m.id === id),
        t,
      )
    for (const [i, m] of operations.entries()) {
      if (!i) continue
      assert.deepEqual(m.startLayerHint, operations[i - 1].endLayerHint)
      const mid = sample(mesh, m, 0.5)
      for (const { vertices } of mesh.faces)
        for (const [j, a] of vertices.entries()) {
          const b = vertices[(j + 1) % 3]
          near(norm(sub(mid[a], mid[b])), norm(sub(m.startPositionsMm[a], m.startPositionsMm[b])))
        }
    }
    const base = name === 'seahorse' ? 'kite.first' : 'lower'
    const flat = at(base, 0)
    for (const [i, v] of mesh.vertices.entries()) near(norm(sub(flat[i], [...v.uvMm, 0])), 0)
    for (const id of ['vertical', 'horizontal']) {
      const guide = operations.find((m) => m.id === id)
      assert.ok(guide.creases.length > 0)
      assert.ok(at(id, 0.5).some((p) => Math.abs(p[2]) > 50))
    }
    if (name === 'seahorse') {
      assert.equal(operations.length, 21)
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        for (const [id, fixed] of [
          ['right.open', 3],
          ['right', 3],
          ['left.open', 1],
          ['left', 1],
        ]) {
          near(norm(sub(at(id, t)[fixed], at(id, 0)[fixed])), 0)
        }
      }
      const end = at('hook', 1).map(diamond)
      near(end[0][0], -0.1239456612028551)
      assert.ok(end[2][0] < -0.22 && end[2][1] > 0.54)
      assert.ok(end[0][1] > Math.min(...end.map((p) => p[1])) + 0.18)
    } else {
      assert.equal(operations.length, 38)
      for (const t of [0.25, 0.5, 0.75, 1]) near(norm(sub(at('third', t)[1], at('third', 0)[1])), 0)
      const [x, y] = diamond(at('third', 1)[3])
      near(x, 0)
      near(y, (Math.SQRT2 - 1) / 2)
      const end = at('farLift', 1)
      const z = end.map((p) => p[2])
      assert.ok(Math.max(...z) > 21)
      near(Math.max(...z), -Math.min(...z))
      near(diamond(end[3])[0], -0.784)
      const nearTip = z.indexOf(Math.max(...z))
      near(norm(sub(end[nearTip], at('farLift', 0.5)[nearTip])), 0)
    }
  })
}

test('nested packet reverses share the open reference and require increasing stations', () => {
  const doc = source('hammerhead')
  doc.steps.length = doc.steps.findIndex((s) => s.id === 'hammer') + 1
  for (const [i, at] of [0.8, 0.9, 0.96].entries()) {
    const last = doc.steps.at(-1)
    doc.steps.push({
      ...last,
      id: 'bend' + i,
      at,
      angleDeg: [78, 85, 60][i],
      target: last.id + '.tip',
      crease: last.id + '.headLine',
    })
  }
  const { lesson } = compile(doc)
  const bends = openDocument(JSON.stringify(lesson)).lesson.geometry.operations.slice(-4)
  assert.deepEqual(
    bends.map((m) => m.bends.length),
    [1, 2, 3, 4],
  )
  assert.deepEqual(bends[0].reference, bends[3].reference)
  doc.steps.at(-1).at = 0.9
  assert.throws(() => compile(doc), { code: 'E_TARGET', step: 'bend2' })
  doc.steps.at(-1).crease = 'hammer.headLine'
  assert.throws(() => compile(doc), { code: 'E_REF' })
})
test('reject ambiguous pinch, reused kite pocket and invalid saved linkage', () => {
  const shark = source('hammerhead')
  shark.steps.find((s) => s.id === 'third').center = 'nw'
  assert.throws(() => compile(shark), { code: 'E_TARGET', step: 'third' })
  const horse = source('seahorse')
  horse.steps.find((s) => s.id === 'left').tip = 'se'
  assert.throws(() => compile(horse), { code: 'E_TRAPPED' })
  const { lesson } = compile(source('seahorse'))
  lesson.geometry.operations.find((m) => m.joint === 'spine').bends[0].root = -1
  assert.throws(() => openDocument(JSON.stringify(lesson)), { code: 'E_LESSON' })
})

test('a kite cannot start with a setup fold still closed', () => {
  const horse = source('seahorse')
  horse.steps = [horse.steps[0], horse.steps.find((s) => s.op === 'kiteBase')]
  assert.throws(() => compile(horse), { code: 'E_SUBSET', step: 'kite' })
})
