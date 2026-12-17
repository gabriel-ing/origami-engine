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
    fold: 'Fold the paper',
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
    creases: m.creases.map((c, j) => ({
      ...c,
      id: m.id + '.crease' + (j || ''),
      sheet: 'paper',
      establishedAt: 1,
    })),
  }))
  const { sheet } = source
  return {
    format: 'fold-spec',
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
  const turn = rotation(op.axisMm, op.angleDeg * t)
  const ids = new Set(op.movingFaces)
  const moving = new Set(
    mesh.faces.filter((f) => op.kind === 'rigid' || ids.has(f.id)).flatMap((f) => f.vertices),
  )
  return op.startPositionsMm.map((p, i) => (moving.has(i) ? turn(p) : ([...p] as Vec)))
}
