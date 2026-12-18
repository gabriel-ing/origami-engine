import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { compile, sample } from '../dist/index.js'

const entries = JSON.parse(readFileSync('examples/library.json', 'utf8'))
test('library includes every instruction file exactly once', () => {
  assert.deepEqual(
    entries.map((item) => item.file + '.instructions.json').sort(),
    readdirSync('examples')
      .filter((name) => name.endsWith('.instructions.json'))
      .sort(),
  )
})

test('Christmas levels retain their silhouettes and export as hinge lessons', () => {
  const christmas = entries.filter((item) => item.group === 'Christmas')
  assert.deepEqual(
    christmas.map((item) => item.level),
    [1, 2, 3, 4, 5],
  )
  // Normalised sheet coordinates, or fractions of a half-diagonal for the tree.
  const landmarks = {
    hat: [
      [0, 0.19],
      [1, 0.19],
      [0.63, 0.75],
    ],
    gift: [
      [0.22, 0.22],
      [0.78, 0.705],
      [0.44, 0.63],
      [0.56, 0.63],
    ],
    bauble: [
      [0.425, 0.9],
      [0.575, 0.9],
      [0.125, 0.6],
      [0.875, 0.6],
      [0.715, 0.07],
    ],
    stocking: [
      [0.375, 0.87],
      [0.625, 0.87],
      [0.85, 0.285],
      [0.79, 0.225],
    ],
    tree: [
      [0, 0.6],
      [0, 0.24],
      [0, 0.02],
      [-0.18, -0.54],
      [0.18, -0.54],
    ],
  }
  for (const { file, diamond } of christmas) {
    const { lesson } = compile(readFileSync('examples/' + file + '.instructions.json', 'utf8'), {
      output: 'fold-spec',
    })
    const {
      meshes: [mesh],
      operations,
    } = lesson.geometry
    const side = lesson.sheets[0].widthMm
    const pose = sample(mesh, operations.at(-1), 1)
    assert.ok(pose.every(([, , z]) => Math.abs(z) < 1e-7))
    const points = pose.map(([x, y]) =>
      diamond ? [(x - y) / side, (x + y) / side] : [x / side + 0.5, y / side + 0.5],
    )
    for (const [x, y] of landmarks[file])
      assert.ok(
        points.some(([u, v]) => Math.hypot(u - x, v - y) < 1e-7),
        file + ' ' + [x, y],
      )
  }
})
