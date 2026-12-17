// Opt-in unsolved acceptance tests. Keep failing until the guarantee exists.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile } from '../dist/index.js'
import { transverse } from '../dist/contact.js'
import { rotation } from '../dist/math.js'

test('certify swept triangle events between otherwise clear samples', () => {
  const axis = [
    [0, 0, 0],
    [0, 0, 1],
  ]
  const wall = [
    [0.99, -0.001, 0],
    [1.01, -0.001, 0],
    [1, 0.001, 0],
  ]
  const blade = [
    [1, 0, -0.01],
    [0.99, 0, 0.01],
    [1.01, 0, 0.01],
  ]
  const hits = (t) => transverse(wall, blade.map(rotation(axis, (t - 1 / 64) * 180)), 1e-10)
  assert.ok(hits(1 / 64))
  assert.ok(!Array.from({ length: 33 }, (_, i) => hits(i / 32)).some(Boolean))
  const result = compile(readFileSync('examples/half.instructions.json', 'utf8'), {
    contact: 'continuous',
  })
  assert.equal(result.report.contact, 'continuous')
})

test('export coupled square-base motion to an unmodified Fold Studio player', () => {
  const result = compile(readFileSync('examples/bird.instructions.json', 'utf8'), {
    output: 'fold-spec',
  })
  assert.equal(result.lesson.geometry.operations[8].kind, 'sampled')
})
