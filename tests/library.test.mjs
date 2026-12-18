import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { catalogue } from '../tools/catalogue.mjs'
import { compile, sample } from '../dist/index.js'

const entries = catalogue()
test('library includes every instruction file exactly once', () => {
  assert.deepEqual(
    entries
      .map((item) => item.file + (item.assembly ? '.assembly.json' : '.instructions.json'))
      .sort(),
    readdirSync('examples')
      .filter((name) => name.endsWith('.instructions.json') || name.endsWith('.assembly.json'))
      .sort(),
  )
})

test('unlisted models and assemblies are discovered with optional metadata overrides', () => {
  const directory = mkdtempSync(join(tmpdir(), 'origami-catalogue-'))
  try {
    const source = readFileSync('examples/dog.instructions.json', 'utf8')
    const assembly = readFileSync('examples/pinwheel.assembly.json', 'utf8')
    writeFileSync(join(directory, 'new-dog.instructions.json'), source)
    writeFileSync(join(directory, 'new-ornament.assembly.json'), assembly)
    writeFileSync(join(directory, 'library.json'), JSON.stringify([]))
    assert.deepEqual(
      catalogue(directory).map(({ file, group, assembly }) => [file, group, !!assembly]),
      [
        ['new-dog', 'Models', false],
        ['new-ornament', 'Advanced', true],
      ],
    )
    writeFileSync(
      join(directory, 'library.json'),
      JSON.stringify([{ file: 'new-dog', group: 'Practice', diamond: true }]),
    )
    const examples = catalogue(directory)
    assert.equal(examples[0].group, 'Practice')
    assert.equal(examples[0].source, source)
    assert.equal(examples[0].diamond, true)
    assert.equal(examples[1].source, assembly)
    writeFileSync(
      join(directory, 'library.json'),
      JSON.stringify([{ file: 'new-dog' }, { file: 'new-dog' }]),
    )
    assert.throws(() => catalogue(directory), /Duplicate catalogue metadata/)
    writeFileSync(join(directory, 'library.json'), JSON.stringify([{ file: 'missing' }]))
    assert.throws(() => catalogue(directory), /missing file/)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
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

test('jumping frog keeps both forelegs spread while pleating the rear packet', () => {
  const { lesson } = compile(readFileSync('examples/frog.instructions.json', 'utf8'))
  const {
    operations,
    meshes: [mesh],
  } = lesson.geometry
  const [spring, down] = operations.slice(-2)
  assert.equal(operations[6].joint, 'waterbomb')
  assert.ok(down.movingFaces.every((id) => spring.movingFaces.includes(id)))
  for (const op of [spring, down])
    for (const t of [0, 0.5, 1]) {
      const pose = sample(mesh, op, t)
      for (const [i, sign] of [
        [2, 1],
        [3, -1],
      ]) {
        assert.ok(Math.hypot(pose[i][0] - sign * 60, pose[i][1] + 30, pose[i][2]) < 1e-7)
      }
    }
  const [a, b] = sample(mesh, down, 1)
  assert.ok(Math.abs(a[0] + b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7)
  assert.ok(a[0] < -45 && a[1] < -72 && a[1] > -73)
})
