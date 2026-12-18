import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileAssembly, openAssembly, sampleAssembly } from '../dist/index.js'
import { norm, sub } from '../dist/math.js'

const pinwheel = () => JSON.parse(readFileSync('examples/pinwheel.assembly.json'))
function pair() {
  const doc = pinwheel()
  const unit = JSON.parse(readFileSync('examples/half.instructions.json'))
  Object.assign(unit.steps[0], { from: 'north', to: 'south' })
  doc.units = [{ id: 'folded', document: unit }]
  const part = { unit: 'folded', text: 'Place the unit.', angleDeg: 0 }
  doc.parts = [
    { ...part, id: 'host', join: { kind: 'origin', anchor: [0.5, 0.25] }, entryMm: [0, 0, 0] },
    {
      ...part,
      id: 'insert',
      join: {
        kind: 'tuck',
        part: 'host',
        tab: [0.1, 0.2],
        between: [
          [0.8, 0.2],
          [0.8, 0.8],
        ],
      },
      entryMm: [150, 0, 0],
    },
  ]
  return doc
}
test('two copies of the same unit retain separate poses and slide between ordered layers', () => {
  const a = compileAssembly(pair())
  const saved = openAssembly(JSON.stringify(a.lesson))
  assert.equal(saved.lesson.units.length, 1)
  assert.equal(saved.report.samples.insert.length, 33)
  const [left, right] = sampleAssembly(saved, 1, 1)
  assert.deepEqual([left.id, right.id], ['host', 'insert'])
  assert.ok(Math.min(...right.ranks) > Math.min(...left.ranks))
  assert.ok(Math.max(...right.ranks) < Math.max(...left.ranks))
  for (const t of [0, 0.5, 1, 0.25, 0]) {
    const [a, b] = sampleAssembly(saved, 1, t)
    assert.deepEqual(a.positionsMm, left.positionsMm)
    assert.ok(Math.abs(b.positionsMm[0][0] - a.positionsMm[0][0] - 105 - 150 * (1 - t)) < 1e-7)
    assert.equal(a.positionsMm.length, b.positionsMm.length)
  }
})
test('an eight-unit ornament closes each spoke without merging sheet identities', () => {
  const a = compileAssembly(pinwheel())
  const saved = openAssembly(JSON.stringify(a.lesson))
  const sheets = sampleAssembly(saved, 7, 1)
  assert.equal(sheets.length, 8)
  assert.equal(new Set(sheets.map((p) => p.id)).size, 8)
  for (const [i, p] of sheets.entries()) {
    const theta = (i * Math.PI) / 4
    const r = 100 * Math.SQRT2
    assert.ok(norm(p.positionsMm[0]) < 1e-7)
    assert.ok(norm(sub(p.positionsMm[2], [r * Math.cos(theta), r * Math.sin(theta), 0])) < 1e-7)
    const next = sheets[(i + 1) % 8]
    assert.ok(
      p.positionsMm.some(
        (v) =>
          norm(v) > 100 && norm(v) < 120 && next.positionsMm.some((w) => norm(sub(v, w)) < 1e-7),
      ),
    )
  }
  assert.deepEqual(a.report.samples, saved.report.samples)
  const bad = structuredClone(a.lesson)
  bad.units[0].document.geometry.operations[0].angleDeg = 0
  assert.throws(() => openAssembly(bad), { code: 'E_LESSON' })
})
test('reject mismatched anchors, collisions, closed entrances and unknown units', () => {
  for (const [make, change, code] of [
    [pinwheel, (p) => (p.angleDeg += 2), 'E_TARGET'],
    [pinwheel, (p) => (p.unit = 'missing'), 'E_REF'],
    [pinwheel, (p) => (p.id = 'ray1'), 'E_ID'],
    [pinwheel, (p) => (p.entryMm = [80, -30, 0]), 'E_CONTACT'],
    [pair, (p) => p.join.between.reverse(), 'E_TARGET'],
    [pair, (p) => (p.entryMm = [0, 150, 0]), 'E_CONTACT'],
    [pair, (p) => (p.entryMm = [0, 0, 0]), 'E_TARGET'],
  ]) {
    const doc = make()
    change(doc.parts[1])
    assert.throws(() => compileAssembly(doc), { code, step: doc.parts[1].id }, String(change))
  }
})

test('turning over the pocket reverses which wall is underneath', () => {
  const doc = pair()
  Object.assign(doc.parts[0], { axis: [1, 0, 0], angleDeg: 180 })
  assert.throws(() => compileAssembly(doc), { code: 'E_TARGET', step: 'insert' })
  doc.parts[1].join.between.reverse()
  const result = compileAssembly(doc)
  const [pocket, tab] = openAssembly(JSON.stringify(result.lesson)).placed
  assert.equal(pocket.layerAxis[2], 1)
  assert.ok(Math.max(...tab.ranks) < Math.max(...pocket.ranks))
  assert.deepEqual(result.placed, [pocket, tab])
})

test('two units can meet at a right angle along a complete edge', () => {
  const doc = pair()
  Object.assign(doc.parts[1], {
    axis: [1, 0, 0],
    angleDeg: 90,
    entryMm: [0, 0, 75],
    join: {
      kind: 'edge',
      part: 'host',
      from: [
        [0, 0],
        [1, 0],
      ],
      to: [
        [0, 0],
        [1, 0],
      ],
    },
  })
  const result = compileAssembly(doc)
  const [floor, wall] = sampleAssembly(result, 1, 1)
  assert.ok(Math.abs(wall.layerAxis[1] + 1) < 1e-8)
  for (const i of [0, 1]) assert.ok(norm(sub(floor.positionsMm[i], wall.positionsMm[i])) < 1e-7)
  assert.equal(Math.max(...wall.positionsMm.map((p) => p[2])), 75)
  assert.equal(Math.max(...sampleAssembly(result, 1, 0.5)[1].positionsMm.map((p) => p[2])), 112.5)
})
