import assert from 'node:assert/strict'
import test from 'node:test'
import { catalogue, coverKey } from '../tools/catalogue.mjs'
import { readFileSync } from 'node:fs'
import { compile, sample } from '../dist/index.js'
import { openDocument } from '../dist/saved.js'
import { norm, sub } from '../dist/math.js'

const entries = catalogue()
const covers = JSON.parse(readFileSync('viewer/covers.json', 'utf8'))
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
for (const [file, count] of [
  ['heron', 39],
  ['turtle', 24],
  ['penguin', 19],
]) {
  test(file + ' folds from a flat square and replays each motion', () => {
    const entry = entries.find((item) => item.file === file)
    assert.equal(entry.group, 'Advanced')
    assert.equal(covers[coverKey(entry)].steps, count)
    const { lesson, report } = compile(entry.source)
    assert.equal(lesson.instructions.steps.length, count)
    assert.equal(report.contact, 'sampled')
    assert.ok(report.metrics.strain.value < 1e-8)
    assert.ok(report.metrics.seamMm.value < 1e-6)
    const saved = openDocument(JSON.stringify(lesson))
    assert.deepEqual(saved.report.samples, report.samples)
    const {
      meshes: [mesh],
      operations,
    } = lesson.geometry
    const replay = saved.lesson.geometry
    assert.equal(operations.length, count)
    const half = lesson.sheets[0].widthMm / 2
    let pose = mesh.vertices.map((v) => [...v.uvMm, 0])
    for (const [i, op] of operations.entries()) {
      const mid = sample(mesh, op, 0.5)
      const end = sample(mesh, op, 1)
      // JSON stores both signs of zero as 0.
      for (const [t, expected] of [
        [0.5, mid],
        [1, end],
      ]) {
        const actual = sample(replay.meshes[0], replay.operations[i], t)
        assert.equal(actual.length, expected.length)
        for (const [j, p] of actual.entries()) close(norm(sub(p, expected[j])), 0)
      }
      assert.ok(
        mid.some((p, j) => norm(sub(p, end[j])) > 0.1),
        op.id,
      )
      for (const [j, p] of op.startPositionsMm.entries()) close(norm(sub(p, pose[j])), 0)
      if (i) assert.deepEqual(op.startLayerHint.ranks, operations[i - 1].endLayerHint.ranks)
      pose = end
    }
    const at = (x, y) =>
      pose[mesh.vertices.findIndex(({ uvMm: [u, v] }) => u === x * half && v === y * half)]
    const sw = at(-1, -1),
      se = at(1, -1),
      ne = at(1, 1),
      nw = at(-1, 1)
    if (file === 'heron') {
      assert.deepEqual(
        operations.filter((op) => op.joint === 'pleat').map((op) => op.bends.length),
        [1, 1, 2, 3, 4, 2],
      )
      assert.ok(nw[0] < -80 && se[0] > 110 && nw[1] > se[1] + 60)
      close(sw[2], -ne[2])
      assert.ok(ne[2] > 70)
      close(sw[1], ne[1])
    } else if (file === 'turtle') {
      close(at(0, 0)[1], -28.8)
      close(sw[0], -se[0])
      assert.ok(sw[1] < -140 && se[1] < -140)
      close(sw[2], 0)
      close(se[2], 0)
      close(nw[2], ne[2])
      assert.ok(ne[2] > 20 && ne[0] > 90 && nw[0] < -90)
    } else {
      assert.equal(entry.diamond, true)
      close(nw[0], se[1])
      close(nw[1], se[0])
      close(nw[2], se[2])
      assert.ok(nw[2] > 21)
      const bill = operations.at(-1)
      assert.equal(bill.id, 'chinLift')
      close(sw[2], 0.11 * half * Math.SQRT2 * Math.sin((35 * Math.PI) / 180))
      for (const point of [nw, se])
        close(norm(sub(point, bill.startPositionsMm[pose.indexOf(point)])), 0)
    }
  })
}
