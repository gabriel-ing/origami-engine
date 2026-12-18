import test from 'node:test'
import assert from 'node:assert/strict'
import { transverse, contacts } from '../dist/contact.js'
import { rotation } from '../dist/math.js'
const wall = [
  [-2, -2, 0],
  [2, -2, 0],
  [0, 2, 0],
]
const budget = { pairs: 100 }
test('interior penetration during rigid motion with clear endpoints', () => {
  const axis = [
    [0, 0, 0],
    [0, 1, 0],
  ]
  const face = [
    [-1, 0, 0.5],
    [1, 0, 0.5],
    [0, 1, 0.5],
  ]
  const crosses = (t) => transverse(wall, face.map(rotation(axis, 180 * t)), 1e-9)
  assert.deepEqual([0, 0.5, 1].map(crosses), [false, true, false])
  assert.throws(
    () =>
      contacts(
        [
          [0, 1, 2],
          [3, 4, 5],
        ],
        [...wall, ...face.map(rotation(axis, 90))],
        1e-9,
        budget,
      ),
    { code: 'E_CONTACT' },
  )
})
test('coplanar touches pass, ties and rank exchanges fail', () => {
  const p = [...wall, ...wall],
    tris = [
      [0, 1, 2],
      [3, 4, 5],
    ]
  assert.ok(!transverse(wall, wall, 1e-9))
  assert.ok(!transverse(wall, [wall[0], wall[1], [0, 0, 1]], 1e-9))
  contacts(tris, p, 1e-9, budget, [0, 1])
  assert.throws(() => contacts(tris, p, 1e-9, budget, [0, 0]), { code: 'E_LAYER_ENCODING' })
  const near = [...wall, ...wall.map(([x, y]) => [x, y, -0.001])]
  assert.throws(() => contacts(tris, p, 1e-9, budget, [0, 1], near), { code: 'E_LAYER_CYCLE' })
  assert.throws(() => contacts(tris, p, 1e-9, { pairs: 0 }), { code: 'E_INDETERMINATE' })
})
test('coincident vertical layers also require ranks', () => {
  const vertical = wall.map(
    rotation(
      [
        [0, 0, 0],
        [1, 0, 0],
      ],
      90,
    ),
  )
  assert.throws(
    () =>
      contacts(
        [
          [0, 1, 2],
          [3, 4, 5],
        ],
        [...vertical, ...vertical],
        1e-9,
        budget,
        [0, 0],
      ),
    { code: 'E_LAYER_ENCODING' },
  )
})
