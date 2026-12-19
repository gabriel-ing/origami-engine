import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile } from '../dist/index.js'
import { openDocument } from '../dist/saved.js'

const fixture = readFileSync('examples/diagonals.fold.json', 'utf8')
const source = (name) => readFileSync('examples/' + name + '.instructions.json', 'utf8')

test('a resolved checkpoint lesson replays without source and keeps compilation strict', () => {
  const { lesson, report } = openDocument(fixture)
  assert.deepEqual(lesson, JSON.parse(fixture))
  assert.deepEqual(report.samples, compile(source('diagonals')).report.samples)
  assert.equal(report.kind, 'replay')
  assert.ok(!('sourceMap' in report))
  assert.ok(!('targetMm' in report.metrics))
  assert.throws(() => compile(fixture), { code: 'E_SCHEMA' })
  assert.throws(() => openDocument(JSON.stringify(source('half'))), { code: 'E_SCHEMA' })
  assert.throws(
    () => openDocument(fixture.replace('"format":', '"for\\u006dat":"other","format":')),
    { code: 'E_SCHEMA' },
  )
})

test('saved lessons reject unsupported formats, invalid meshes, broken timelines and pose jumps', () => {
  for (const [change, code = 'E_LESSON'] of [
    [(l) => (l.specVersion = '2')],
    [(l) => (l.format = 'origami-engine')],
    [(l) => (l.sheets[0].front.color = null)],
    [(l) => (l.geometry.meshes[0].faces[1].vertices[2] = -1)],
    [(l) => (l.geometry.meshes[0].vertices[0].uvMm = [null, 1])],
    [(l) => (l.instructions.steps[0].runs = [])],
    [(l) => (l.instructions.steps.at(-1).runs[0].operation = 'missing')],
    [(l) => (l.instructions.steps[1].id = 'first')],
    [(l) => (l.geometry.operations[0].axisMm[0] = l.geometry.operations[0].axisMm[1])],
    [
      (l) => {
        const c = l.geometry.operations[0].creases[0]
        c.segmentMm[1] = c.segmentMm[0]
      },
    ],
    [
      (l) => {
        const faces = l.geometry.operations[1].movingFaces
        faces.push(faces[0])
      },
    ],
    [(l) => (l.geometry.operations[1].movingFaces = ['missing'])],
    [(l) => (l.geometry.operations[1].durationMs = 0)],
    [(l) => (l.geometry.operations[2].startLayerHint.ranks[0] = 17)],
    [(l) => (l.geometry.operations[3].startPositionsMm[0][0] += 1), 'E_SEAM'],
  ]) {
    const lesson = JSON.parse(fixture)
    change(lesson)
    assert.throws(() => openDocument(JSON.stringify(lesson)), { code }, String(change))
  }
})

test('native motions survive serialization and reject unknown mechanisms', () => {
  for (const name of ['reverse', 'squash', 'bird']) {
    const { lesson } = openDocument(source(name))
    const json = JSON.stringify(lesson)
    assert.equal(JSON.stringify(openDocument(json).lesson), json)
    lesson.geometry.operations.find((m) => m.kind === 'coupled').joint = 'unknown'
    assert.throws(() => openDocument(JSON.stringify(lesson)), { code: 'E_LESSON' })
  }
})
