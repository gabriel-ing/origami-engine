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
