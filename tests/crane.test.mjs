import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { compile, sample } from '../dist/index.js'
import { sub, norm, unit, dot } from '../dist/math.js'
const crane = JSON.parse(readFileSync('examples/crane.instructions.json'))
const angle = (p, q) => (Math.acos(dot(unit(p), unit(q))) * 180) / Math.PI
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' vs ' + b)
test('11 authored calls form a connected crane with supported points and an open body', () => {
  const { lesson, report } = compile(crane)
  const {
    operations,
    meshes: [m],
  } = lesson.geometry
  assert.equal(operations.length, 32)
  assert.equal(report.contact, 'sampled')
  assert.ok(report.metrics.strain.value < 1e-5)
  assert.ok(report.metrics.seamMm.value < 0.00015)
  const last = operations.at(-1),
    p = sample(m, last, 1)
  const locate = (x, y) =>
    m.vertices.findIndex(({ uvMm: [u, v] }) => Math.hypot(u - x, v - y) < 1e-7)
  const at = (x, y) => p[locate(x, y)]
  const neck = at(-26.25, 26.25),
    head = at(-61.875, 61.875),
    tail = at(26.25, -26.25)
  near(angle([0, -1, 0], sub(head, neck)), 135)
  near(angle([0, -1, 0], sub(at(75, -75), tail)), 135)
  near(angle(sub(head, neck), sub(at(-75, 75), head)), 75)
  const d = (2 - Math.SQRT2) * 75
  const front = at(d, d),
    back = at(-d, -d)
  near(norm(sub(front, back)), 6)
  for (const sign of [-1, 1]) {
    const wing = sub(at(sign * 75, sign * 75), at(sign * d, sign * d))
    near(angle([0, 1, 0], wing), 85)
    assert.ok(wing[2] * sign > 0)
  }
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const pose = sample(m, last, t)
    for (const i of [1, 3]) near(norm(sub(pose[i], p[i])), 0)
  }
  assert.ok(JSON.stringify(lesson).length < 12000000)
})
test('incompatible packet, impossible gap and non-flat core move fail at source', () => {
  for (const [i, patch, code] of [
    [6, { crease: 'bird.rightRoot' }, 'E_REF'],
    [10, { gapMm: 100 }, 'E_TARGET'],
    [10, { op: 'checkpoint' }, 'E_SCHEMA'],
  ]) {
    const d = structuredClone(crane)
    Object.assign(d.steps[i], patch)
    assert.throws(() => compile(d), { code })
  }
})
