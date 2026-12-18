import type { Assembly, PlacedSheet } from './assembly.js'
import { fanPose } from './fan.js'
import { spinePose } from './spine.js'
import { vertexPose } from './radial.js'
import { identity, inFrame, sinkPose } from './pocket.js'
import { subdivide } from './references.js'
import { starPose } from './star.js'
import { miuraPose } from './miura.js'
import { deploy } from './wings.js'
import { square, petal, reverse, pleat, squash } from './kinematics.js'
import { norm, sub, add, mul } from './math.js'
import { fail } from './error.js'
import type { Engine } from './engine.js'
import type { Source } from './source.js'
import { flat, rotation } from './math.js'
import type { Vec } from './math.js'

export function resolve(engine: Engine, source: Source) {
  const cells = engine.panels.flatMap((f) =>
    engine.triangles(f).map((vertices) => ({ f, vertices })),
  )
  const mesh = {
    id: 'paperMesh',
    sheet: 'paper',
    vertices: engine.rest.map((p, i) => ({
      id: ['sw', 'se', 'ne', 'nw'][i] ?? 'v' + i,
      uvMm: flat(p),
    })),
    faces: cells.map(({ vertices }, i) => ({ id: 'f' + i, vertices })),
  }
  const hint = (i: number) => ({ axis: [0, 0, 1] as Vec, ranks: cells.map(({ f }) => f.ranks[i]) })
  const headings: Record<string, string> = {
    squashFold: 'Squash the pocket',
    waterbombBase: 'Collapse the waterbomb base',
    vertexFold: 'Fold the four creases together',
    sinkFold: 'Sink the closed point',
    swivelFold: 'Swivel the flap',
    fanBase: 'Gather the fan',
    closeFan: 'Flatten the fan',
    packetEar: 'Pinch the folded layers',
    rabbitEar: 'Fold a rabbit ear',
    squareBase: 'Collapse the square base',
    petalFold: 'Lift the petal',
    insideReverseFold: 'Inside reverse fold',
    outsideReverseFold: 'Outside reverse fold',
    spreadWings: 'Spread the wings',
    openBody: 'Open the body',
    fold: 'Fold the paper',
    hinge: 'Rotate the flap',
    unfold: 'Open the fold',
    checkpoint: 'Check the layers',
    turnOver: 'Turn the sheet over',
  }
  const steps = source.steps.map((s) => ({
    id: s.id,
    title: { en: s.title ?? headings[s.op] ?? s.op },
    body: { en: s.text },
    runs: s.op === 'checkpoint' ? [] : [{ operation: s.id, from: 0, to: 1 }],
  }))
  const actions = source.steps.filter((s) => s.op !== 'checkpoint')
  const operations = engine.motions.map((m, i) => ({
    ...m,
    mesh: mesh.id,
    sheet: 'paper',
    durationMs: actions[i].durationMs ?? 2200,
    easing: 'smoothstep',
    startPositionsMm: engine.poses[i],
    startLayerHint: hint(i),
    endLayerHint: hint(i + 1),
    ...(m.kind === 'hinge'
      ? { movingFaces: mesh.faces.filter((_, j) => cells[j].f.moving.has(i)).map((f) => f.id) }
      : {}),
    layers: [],
    creases: subdivide(engine, m.creases).map((c, j) => ({
      ...c,
      id: m.id + '.crease' + (j || ''),
      sheet: 'paper',
      establishedAt: 1,
    })),
  }))
  const { sheet } = source
  return {
    format: operations.some((m) => m.kind === 'coupled') ? 'origami-engine' : 'fold-spec',
    specVersion: '1.0.0-draft.1',
    defaultLocale: 'en',
    metadata: { title: { en: source.title }, materialOutside: sheet.up === 'outside' ? 'A' : 'B' },
    sheets: [
      {
        id: 'paper',
        widthMm: sheet.sizeMm,
        heightMm: sheet.sizeMm,
        front: { color: sheet.outside },
        back: { color: sheet.inside },
      },
    ],
    geometry: { meshes: [mesh], operations },
    instructions: { steps },
  }
}
export type Lesson = ReturnType<typeof resolve>
export type Operation = Lesson['geometry']['operations'][number]
export type Mesh = Lesson['geometry']['meshes'][number]

/** Evaluate an exported motion at geometric (already eased) progress. */
export function sample(mesh: Mesh, op: Operation, t: number) {
  if (!(t >= 0 && t <= 1)) throw RangeError('Progress outside [0,1]')
  if (op.kind === 'coupled') {
    if (op.joint === 'sink') {
      const solve = sinkPose(op, t)
      return mesh.vertices.map((v) => solve([...v.uvMm, 0]))
    }
    if (op.joint === 'fan') {
      const solve = fanPose(op, t)
      return mesh.vertices.map((v) => solve(v.uvMm))
    }
    if (op.joint === 'vertex') {
      const solve = vertexPose(op, t)
      return mesh.vertices.map((v, i) =>
        solve(op.packet ? op.startPositionsMm[i] : [...v.uvMm, 0], op.startPositionsMm[i]),
      )
    }
    if (op.joint === 'waterbomb') return op.startPositionsMm.map(square(t, true))
    if (op.joint === 'star') return op.startPositionsMm.map(starPose(op, t))
    if (op.joint === 'miura') {
      const evaluate = miuraPose(op, t)
      return mesh.vertices.map((v) => evaluate(v.uvMm))
    }
    if (op.joint === 'wings') return deploy(op, t)
    if (op.joint === 'pleat') {
      const solve = pleat(t, op)
      return mesh.vertices.map((v, i) => solve(v.uvMm, op.startPositionsMm[i], i))
    }
    if (op.joint === 'spine') return op.reference.map(spinePose(op, t))
    if (op.joint === 'reverse') {
      const solve = inFrame(op.frame ?? identity, reverse(t, op.degrees, op.outside))
      return mesh.vertices.map((v) => solve([...v.uvMm, 0]))
    }
    if (op.joint === 'squash') {
      const solve = inFrame(op.frame ?? identity, squash(t))
      return mesh.vertices.map((v) => solve([...v.uvMm, 0]))
    }
    if (op.joint === 'square') return op.startPositionsMm.map(square(t))
    const pose: Vec[] = [],
      solve = petal(t, op.scale)
    mesh.faces.forEach((f, k) => {
      for (const i of f.vertices) {
        const p = solve(op.startPositionsMm[i], op.startLayerHint.ranks[k])
        if (pose[i] && norm(sub(pose[i], p)) > op.scale * 1e-7)
          fail('E_SEAM', 'Inconsistent coupled attachment.')
        pose[i] = p
      }
    })
    return pose
  }
  const turn = rotation(op.axisMm, op.angleDeg * t)
  const ids = new Set(op.movingFaces)
  const moving = new Set(
    mesh.faces.filter((f) => op.kind === 'rigid' || ids.has(f.id)).flatMap((f) => f.vertices),
  )
  return op.startPositionsMm.map((p, i) => (moving.has(i) ? turn(p) : ([...p] as Vec)))
}

/** Sample the placement timeline. Only the incoming sheet translates. */
export function sampleAssembly(
  result: { lesson: Assembly; placed: PlacedSheet[] },
  index: number,
  t: number,
) {
  if (!Number.isInteger(index) || index < 0 || index >= result.placed.length || !(t >= 0 && t <= 1))
    throw RangeError('Invalid assembly step or progress.')
  const delta = mul(result.lesson.parts[index].entryMm, 1 - t)
  return result.placed.slice(0, index + 1).map((p, i) => ({
    ...p,
    positionsMm: p.positionsMm.map((q) => (i === index ? add(q, delta) : ([...q] as Vec))),
  }))
}
