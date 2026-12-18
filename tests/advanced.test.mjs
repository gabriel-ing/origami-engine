import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, sample } from '../dist/index.js'
import { openDocument } from '../dist/saved.js'
import { norm, sub } from '../dist/math.js'

const source = (name) => JSON.parse(readFileSync('examples/' + name + '.instructions.json', 'utf8'))
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' vs ' + b)

for (const [name, count] of [
  ['dragon', 41],
  ['miura', 37],
  ['star', 45],
]) {
  test(name + ' retains its coupled motion and final landmarks on replay', () => {
    const { lesson, report } = compile(source(name))
    assert.equal(lesson.format, 'origami-engine')
    const {
      geometry: {
        meshes: [mesh],
        operations,
      },
    } = lesson
    assert.equal(operations.length, count)
    assert.equal(lesson.instructions.steps.length, count)
    assert.equal(report.contact, 'sampled')
    if (name === 'dragon') {
      assert.equal(report.recipes.insideReverseFold, '2')
      assert.equal(report.recipes.spreadWings, '2')
      assert.equal(report.recipes.bendWing, '1')
    }
    const saved = openDocument(JSON.stringify(lesson))
    assert.equal(JSON.stringify(saved.lesson), JSON.stringify(lesson))
    assert.deepEqual(saved.report.samples, report.samples)
    assert.ok(saved.report.metrics.strain.value < 1e-8)
    const last = operations.at(-1)
    const end = sample(mesh, last, 1)
    const half = sample(mesh, last, 0.5)
    assert.ok(half.some((p, i) => norm(sub(p, end[i])) > 1))
    assert.deepEqual(sample(mesh, last, 0.5), half)
    for (const { vertices: ids } of mesh.faces) {
      for (let j = 0; j < 3; j++) {
        const a = ids[j],
          b = ids[(j + 1) % 3]
        close(norm(sub(half[a], half[b])), norm(sub(end[a], end[b])))
      }
    }
    if (name === 'dragon') {
      const reverses = operations.filter((m) => m.joint === 'pleat')
      assert.deepEqual(
        reverses.map((m) => m.bends.length),
        [1, 1, 2, 2, 3, 3],
      )
      const bends = operations.filter((m) => m.bends && m.joint === 'wings')
      assert.equal(bends.length, 6)
      for (const m of bends) {
        const { side, at } = m.bends.at(-1)
        const span = Math.max(...m.reference.map((p, i) => (m.sides[i] === side ? p[1] : 0)))
        const pose = sample(mesh, m, 0.5)
        assert.ok(m.creases.length > 0)
        for (const [i, p] of pose.entries())
          if (m.sides[i] !== side || m.reference[i][1] <= span * at + 1e-7)
            close(norm(sub(p, m.startPositionsMm[i])), 0)
      }
      close(end[0][1], end[2][1])
      close(end[0][2], -end[2][2])
      assert.ok(end[2][2] > 45)
      last.bends[2].at = last.bends[0].at
    } else if (name === 'miura') {
      assert.equal(mesh.faces.length, 200)
      assert.equal(last.creases.length, 180)
      const z = end.map((p) => p[2])
      assert.ok(Math.max(...z) - Math.min(...z) > 20)
      close(
        end[2][1] - end[1][1],
        300 * Math.sqrt(1 - (0.55 * Math.tan((54 * Math.PI) / 180)) ** 2),
      )
      last.skew = 1
    } else {
      const tips = end.filter(([x, y]) => Math.hypot(x, y) > 85)
      assert.equal(tips.length, 16)
      assert.equal(
        last.creases.filter((c) => c.segmentMm.some((p) => Math.hypot(...p) < 1e-7)).length,
        32,
      )
      last.points = 15
    }
    assert.throws(() => openDocument(JSON.stringify(lesson)), { code: 'E_LESSON' })
  })
}

test('advanced recipes reject invalid sequences and unreachable targets', () => {
  const doc = source('dragon')
  doc.steps[8].at = 0.35
  assert.throws(() => compile(doc), { code: 'E_TARGET', step: 'jaw' })
  const early = source('dragon')
  early.steps.splice(13, 1)
  assert.throws(() => compile(early), { code: 'E_REF', step: 'armfront' })
  const miura = source('miura')
  miura.steps[0].angleDeg = 70
  assert.throws(() => compile(miura), { code: 'E_TARGET' })
  const star = source('star')
  star.steps.push({ id: 'extra', op: 'fold', from: 'west', to: 'east', text: 'Fold again.' })
  assert.throws(() => compile(star), { code: 'E_SUBSET', step: 'extra' })
})

const pattern = () => ({
  ...source('bird'),
  steps: [
    {
      op: 'vertexFold',
      id: 'gather',
      text: 'Gather all four rays.',
      center: 'center',
      fixed: 'west',
      creases: [
        { through: 'nw', direction: 'valley', angleDeg: 109.47122063 },
        { through: 'south', direction: 'valley', angleDeg: 90 },
        { through: 'ne', direction: 'valley' },
        { through: 'north', direction: 'mountain', angleDeg: 90 },
      ],
    },
  ],
})
test('four assigned creases move together, preserving an authored fixed sector', () => {
  for (const offset of [0, 1, 2, 3]) {
    const doc = pattern()
    const rays = doc.steps[0].creases
    rays.push(...rays.splice(0, offset))
    const { lesson, report } = compile(doc)
    const {
      operations: [op],
      meshes: [mesh],
    } = openDocument(JSON.stringify(lesson)).lesson.geometry
    assert.equal(op.joint, 'vertex')
    assert.ok(report.metrics.angleDeg.value < 1e-7)
    assert.ok(report.samples.gather.length >= 33)
    const middle = sample(mesh, op, 0.5)
    for (const t of [0, 0.1, 0.5, 0.9, 1, 0.5, 0]) {
      const pose = sample(mesh, op, t)
      if (t === 0.5) assert.deepEqual(pose, middle)
      for (const [
        i,
        {
          uvMm: [x, y],
        },
      ] of mesh.vertices.entries()) {
        if (x <= 0 && y <= -x) close(norm(sub(pose[i], [x, y, 0])), 0)
      }
      for (const f of mesh.faces)
        for (const i of f.vertices)
          for (const j of f.vertices)
            close(
              norm(sub(pose[i], pose[j])),
              norm(sub(op.startPositionsMm[i], op.startPositionsMm[j])),
            )
    }
    const end = sample(mesh, op, 1)
    close(end[1][0], 0)
    close(end[1][2], 75)
  }
})
test('unsatisfiable vertex constraints identify the authored step', () => {
  for (const [change, code, path] of [
    [(s) => (s.fixed = 'south'), 'E_AMBIGUOUS', '/fixed'],
    [(s) => (s.creases[1].angleDeg = 55), 'E_TARGET', '/creases/1/angleDeg'],
    [(s) => (s.creases[3].direction = 'valley'), 'E_TARGET', '/creases'],
    [(s) => (s.creases[2].through = [0.6, 0.9]), 'E_TARGET', '/creases'],
    [(s) => (s.creases[0].through = 'center'), 'E_REF', '/creases/0/through'],
    [(s) => s.creases.forEach((r) => delete r.angleDeg), 'E_TARGET', '/creases'],
  ]) {
    const d = pattern()
    change(d.steps[0])
    assert.throws(() => compile(d), { code, step: 'gather', path: '/steps/0' + path })
  }
  const d = pattern()
  d.steps.push({ id: 'again', op: 'turnOver', text: 'Flip', axis: 'x' })
  assert.throws(() => compile(d), { code: 'E_SUBSET', step: 'again' })
})

test('new advanced models replay their final folds with stable geometry', () => {
  for (const [name, count] of [
    ['phoenix', 41],
    ['dense-miura', 45],
  ]) {
    const { lesson, report } = compile(source(name))
    const {
      meshes: [mesh],
      operations,
    } = lesson.geometry
    assert.equal(operations.length, count)
    assert.equal(report.contact, 'sampled')
    assert.ok(report.metrics.strain.value < 1e-8)
    assert.ok(report.metrics.seamMm.value < 1e-7)
    assert.equal(
      JSON.stringify(openDocument(JSON.stringify(lesson)).lesson),
      JSON.stringify(lesson),
    )
    const last = operations.at(-1)
    const middle = sample(mesh, last, 0.5)
    const end = sample(mesh, last, 1)
    assert.ok(middle.some((point, i) => norm(sub(point, end[i])) > 1))
    for (const face of mesh.faces)
      for (const [a, b] of [
        [0, 1],
        [1, 2],
        [2, 0],
      ]) {
        const [i, j] = [face.vertices[a], face.vertices[b]]
        close(norm(sub(middle[i], middle[j])), norm(sub(end[i], end[j])))
      }
    if (name === 'dense-miura') {
      assert.equal(mesh.faces.length, 288)
      assert.equal(last.creases.length, 264)
      assert.ok(Math.max(...end.map((p) => p[2])) - Math.min(...end.map((p) => p[2])) > 20)
    } else {
      const bends = operations.filter((op) => op.joint === 'wings' && op.bends)
      assert.equal(bends.length, 6)
      for (const op of bends) {
        const side = op.bends.at(-1).side
        const pose = sample(mesh, op, 0.5)
        for (const [i, point] of pose.entries())
          if (op.sides[i] !== side) close(norm(sub(point, op.startPositionsMm[i])), 0)
      }
    }
  }
})
