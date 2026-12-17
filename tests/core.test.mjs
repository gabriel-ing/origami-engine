import test from 'node:test'
import assert from 'node:assert/strict'
import { Engine } from '../dist/engine.js'
import { incidence } from '../dist/chart.js'
import { norm, sub, rotation, orient } from '../dist/math.js'

const near = (a, b) => assert.ok(norm(sub(a, b)) < 1e-7, JSON.stringify([a, b]))
const west = [-50, 0, 0],
  east = [50, 0, 0],
  north = [0, 50, 0],
  south = [0, -50, 0],
  center = [0, 0, 0]
function verify(e) {
  let area = 0
  for (const f of e.panels) {
    for (const tri of e.triangles(f)) {
      const signed = orient(...tri.map((i) => e.rest[i])) / 2
      assert.ok(signed > 0)
      area += signed
    }
    for (const pose of e.poses)
      for (const a of f.ring)
        for (const b of f.ring)
          assert.ok(Math.abs(norm(sub(pose[a], pose[b])) - norm(sub(e.rest[a], e.rest[b]))) < 1e-7)
  }
  assert.ok(Math.abs(area - e.size ** 2) < 1e-6)
  assert.equal(e.rest.length - incidence(e.panels).length + e.panels.length, 1)
}
test('crossed creases share the material intersection and survive two inverses', () => {
  const e = new Engine(100)
  e.fold('half', east, west)
  e.fold('quarter', north, south, 'mountain')
  assert.equal(e.rest.length, 9)
  assert.deepEqual(
    new Set(e.motions[1].creases.map((c) => c.assignment)),
    new Set(['valley', 'mountain']),
  )
  e.unfold('open', 'quarter')
  e.unfold('flat', 'half')
  assert.deepEqual(e.now, e.rest)
  assert.equal(e.panels.length, 4)
  verify(e)
})
test('accessible half separates while lower half stays fixed', () => {
  const e = new Engine(100)
  e.fold('first', east, west)
  assert.throws(() => e.fold('bad', west, center, 'valley', 'exposed'), { code: 'E_TRAPPED' })
  const sheet = new Engine(100)
  sheet.fold('first', east, west)
  sheet.fold('second', east, center, 'valley', 'exposed')
  near(sheet.locate(west), west)
  near(sheet.locate(east), center)
  verify(sheet)
})
test('arbitrary lines and their exact inverse at different scales', () => {
  for (const s of [1, 100, 10000])
    for (let k = 1; k <= 30; k++) {
      const e = new Engine(s),
        p = [-0.41 * s, 0.317 * s, 0],
        q = [0.012 * k * s, -0.45 * s, 0]
      e.fold('a', p, q, k % 2 ? 'valley' : 'mountain')
      const m = e.motions[0]
      assert.ok(rotation(m.axisMm, m.angleDeg / 2)(p)[2] * (k % 2 ? 1 : -1) > 0)
      near(e.locate(p), q)
      e.unfold('undo', 'a')
      verify(e)
    }
})
test('off-centre turnover reverses order and invalidates undo', () => {
  const e = new Engine(100)
  e.fold('a', east, west)
  e.turnOver('flip', 'y')
  near(e.locate(east), center)
  assert.ok(e.panels.some((p) => p.ranks[2] < 0))
  assert.throws(() => e.unfold('bad', 'a'), { code: 'E_UNDO' })
})
