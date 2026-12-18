import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { compile, sample } from '../dist/index.js'
import { openDocument } from '../dist/saved.js'
import { norm, sub } from '../dist/math.js'

const sheet = JSON.parse(readFileSync('examples/half.instructions.json', 'utf8'))
const build = (...steps) =>
  compile(
    {
      ...sheet,
      sheet: { ...sheet.sheet, sizeMm: 100 },
      steps: steps.map((s) => ({ text: s.id, ...s })),
    },
    { output: 'fold-spec' },
  )
const fold = (id, from, to) => ({ op: 'fold', id, from, to })
const undo = (of) => ({ op: 'unfold', of, id: 'open_' + of })
const mark = (id, from, to) => [fold(id, from, to), undo(id)]
const swing = (id, name, angleDeg, direction = 'valley') => ({
  id,
  op: 'hinge',
  target: name + '.flap',
  crease: name + '.crease',
  angleDeg,
  direction,
})
const left = mark('left', 'west', 'center')
const right = mark('right', 'east', 'center')
const raise = swing('raise', 'left', 60)
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' vs ' + b)
const near = (p, q) => close(norm(sub(p, q)), 0)
const degrees = (z, run) => (Math.atan2(z, run) * 180) / Math.PI

test('two independent hinges hold the centre and replay in either direction', () => {
  const { lesson, report } = build(
    ...left,
    ...right,
    raise,
    swing('lift', 'right', 35),
    undo('lift'),
  )
  assert.equal(lesson.format, 'fold-spec')
  assert.deepEqual(Object.keys(report.targetsMm), ['left', 'right'])
  const reopened = openDocument(JSON.stringify(lesson))
  assert.deepEqual(reopened.report.samples, report.samples)
  for (const doc of [lesson, reopened.lesson]) {
    const {
      operations,
      meshes: [mesh],
    } = doc.geometry
    const [a, b, c] = operations.slice(-3)
    assert.deepEqual(a.movingFaces, operations[0].movingFaces)
    assert.deepEqual(b.movingFaces, operations[2].movingFaces)
    assert.deepEqual(c.movingFaces, b.movingFaces)
    assert.deepEqual(a.startLayerHint, c.endLayerHint)
    for (const op of [a, b, c]) {
      const mid = sample(mesh, op, 0.5)
      for (const t of [1, 0.75, 0.5, 0.25, 0, 0.5, 1]) {
        const pose = sample(mesh, op, t)
        if (t === 0.5) assert.deepEqual(pose, mid)
        for (const [
          i,
          {
            uvMm: [x, y],
          },
        ] of mesh.vertices.entries()) {
          const [u, v, z] = pose[i]
          close(v, y)
          if (x === -50) close(degrees(z, -25 - u), op === a ? 60 * t : 60)
          else if (x === 50)
            close(degrees(z, u - 25), op === a ? 0 : op === b ? 35 * t : 35 * (1 - t))
          else near(pose[i], [x, y, 0])
        }
      }
    }
  }
})

test('an angled precrease follows later cuts and accepts relative turns', () => {
  const { lesson, report } = build(
    ...mark('corner', 'nw', 'se'),
    ...mark('cut', 'north', 'south'),
    swing('lift', 'corner', 50),
    swing('lower', 'corner', 20, 'mountain'),
  )
  const {
    operations,
    meshes: [mesh],
  } = openDocument(JSON.stringify(lesson)).lesson.geometry
  assert.equal(report.creases['corner.crease'].length, 2)
  const op = operations.at(-1)
  assert.deepEqual(op.movingFaces, operations[0].movingFaces)
  for (const t of [1, 0.5, 0]) {
    const pose = sample(mesh, op, t)
    const [x, y, z] = pose[3]
    close(degrees(z, (y - x) / Math.SQRT2), 50 - 20 * t)
    for (const [
      i,
      {
        uvMm: [u, v],
      },
    ] of mesh.vertices.entries())
      if (u >= v) near(pose[i], [u, v, 0])
  }
})

test('a corner on a raised panel rotates around its transported 3D crease', () => {
  const { lesson } = build(
    ...mark('corner', 'nw', [0.2, 0.8]),
    ...left,
    raise,
    swing('tip', 'corner', 45),
  )
  const {
    operations,
    meshes: [mesh],
  } = lesson.geometry
  const op = operations.at(-1)
  assert.ok(Math.abs(op.axisMm[0][2] - op.axisMm[1][2]) > 8)
  for (const t of [1, 0.5, 0]) {
    const end = sample(mesh, op, t)
    for (const [i, p] of op.startPositionsMm.entries()) if (i !== 3) near(end[i], p)
    close(norm(sub(end[3], op.startPositionsMm[3])), Math.SQRT2 * 20 * Math.sin((t * Math.PI) / 8))
  }
})

test('hinges reject mismatched, unopened, bent and trapped selections at the authored step', () => {
  const over = fold('cover', 'east', 'west')
  for (const [steps, code, path] of [
    [[raise], 'E_REF', '/target'],
    [[left[0], raise], 'E_REF', '/target'],
    [[...left, ...right, { ...raise, crease: 'right.crease' }], 'E_REF', '/crease'],
    [[...left, fold('cross', 'north', 'south'), raise], 'E_SEAM', '/crease'],
    [
      [
        fold('stack', 'west', 'center'),
        ...mark('guide', [0.25, 0.5], 'center'),
        swing('both', 'guide', 35),
      ],
      'E_AMBIGUOUS',
      '/target',
    ],
    [[...left, over, raise], 'E_TRAPPED', '/target'],
    [[...left, raise, swing('more', 'left', 120)], 'E_TARGET', '/angleDeg'],
    [[...left, raise, over], 'E_SUBSET', ''],
    [[...left, raise, { op: 'turnOver', axis: 'x', id: 'flip' }], 'E_SUBSET', ''],
  ])
    assert.throws(() => build(...steps), {
      code,
      step: steps.at(-1).id,
      path: '/steps/' + (steps.length - 1) + path,
    })
  build(...left, over, swing('under', 'left', 25, 'mountain'))
  build(...left, raise, undo('raise'), over)
})

test('source and saved angles keep folds and rigid turns strict', () => {
  for (const angleDeg of [0, 180, -20, 181, '60'])
    assert.throws(() => build(...left, { ...raise, angleDeg }), { code: 'E_SCHEMA' })
  assert.throws(() => build({ ...left[0], angleDeg: 60 }), { code: 'E_SCHEMA' })
  const { lesson } = build(...left, { op: 'turnOver', axis: 'x', id: 'flip' }, raise)
  const ops = lesson.geometry.operations
  for (const angle of [0, 181, -181, '45', null]) {
    ops.at(-1).angleDeg = angle
    assert.throws(() => openDocument(JSON.stringify(lesson)), {
      code: 'E_LESSON',
      path: '/geometry/operations/3/angleDeg',
    })
  }
  ops.at(-1).angleDeg = 60
  ops[2].angleDeg = 70
  assert.throws(() => openDocument(JSON.stringify(lesson)), {
    code: 'E_LESSON',
    path: '/geometry/operations/2/angleDeg',
  })
})

test('the butterfly poses two layered wings independently around a 10 mm body', () => {
  const { lesson, report } = compile(readFileSync('examples/butterfly.instructions.json', 'utf8'), {
    output: 'fold-spec',
  })
  assert.deepEqual(report.recipes, {})
  assert.ok(report.metrics.seamMm.value < 1e-8)
  assert.ok(report.metrics.angleDeg.value < 1e-8)
  const {
    operations,
    meshes: [mesh],
  } = openDocument(JSON.stringify(lesson)).lesson.geometry
  const [leftWing, rightWing] = operations.slice(-2)
  assert.deepEqual(leftWing.movingFaces, operations[4].movingFaces)
  assert.deepEqual(rightWing.movingFaces, operations[6].movingFaces)
  assert.ok(!leftWing.movingFaces.some((id) => rightWing.movingFaces.includes(id)))
  const first = sample(mesh, leftWing, 1)
  for (const t of [0, 0.25, 0.5, 0.75, 1, 0.5, 0]) {
    const pose = sample(mesh, rightWing, t)
    mesh.vertices.forEach(({ uvMm: [x] }, i) => {
      if (x < 5) near(pose[i], first[i])
    })
    near(pose[0], pose[3])
    near(pose[1], pose[2])
    for (const side of [-1, 1]) assert.ok(pose.some((p) => norm(sub(p, [side * 5, 0, 0])) < 1e-7))
  }
  const end = sample(mesh, rightWing, 1)
  // The clipped corner starts 85 mm out and 18 mm above the inner end of its hinge.
  const radius = (85 * 54 - 18 * 60) / Math.hypot(54, 60)
  close(end[0][2], radius * Math.sin((19 * Math.PI) / 180))
  close(end[1][2], radius * Math.sin((27 * Math.PI) / 180))
  assert.ok(end[0][0] < -33 && end[1][0] > 34 && Math.min(end[0][1], end[1][1]) > 79)
})
