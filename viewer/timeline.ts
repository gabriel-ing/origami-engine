import type { Lesson, Mesh, Operation, Vec } from '../dist/index.js'
import type { openDocument } from '../dist/saved.js'
import { sample, sampleAssembly } from '../dist/player.js'
import { norm, add } from '../dist/math.js'

export type Result = ReturnType<typeof openDocument>

function material(doc: Lesson, marks: Operation['creases'], layerAxis: Vec = [0, 0, 1]) {
  const sheet = doc.sheets[0]
  return {
    side: sheet.widthMm,
    outsideUp: doc.metadata.materialOutside === 'A',
    outside: sheet.front.color,
    inside: sheet.back.color,
    marks,
    layerAxis,
  }
}

export interface Frame {
  mesh: Mesh
  pose: Vec[]
  ranks: number[]
  side: number
  t: number
  op?: Operation
  paper: ReturnType<typeof material>
  byFace?: ReturnType<typeof material>[]
}

// Keep the combined display mesh local to a frame. Material indices in a
// saved assembly belong to the individual units, including repeated copies.
function assemblyTimeline(result: Extract<Result, { placed: unknown }>) {
  const { lesson, placed } = result
  const papers = placed.map((p) => {
    const doc = lesson.units.find((u) => u.id === p.unit)!.document
    return material(
      doc,
      doc.geometry.operations.flatMap((o) => o.creases),
      p.layerAxis,
    )
  })
  const radius = Math.max(
    ...placed.flatMap((p, i) =>
      p.positionsMm.map((q) => Math.max(norm(q), norm(add(q, lesson.parts[i].entryMm)))),
    ),
  )
  return {
    title: lesson.title,
    paper: papers[0],
    steps: lesson.parts.map((part, i) => ({
      title: (part.join.kind === 'tuck' ? 'Insert ' : 'Place ') + part.unit + ' unit',
      text: part.text,
      duration: 1600,
      frame(t: number): Frame {
        const sheets = sampleAssembly(result, i, t)
        const mesh: Mesh = { id: 'assembly', sheet: '', vertices: [], faces: [] }
        const pose: Vec[] = [],
          ranks: number[] = [],
          byFace: Frame['paper'][] = []
        for (const [index, p] of sheets.entries()) {
          const offset = mesh.vertices.length
          mesh.vertices.push(...p.mesh.vertices)
          pose.push(...p.positionsMm)
          ranks.push(...p.ranks)
          for (const f of p.mesh.faces) {
            mesh.faces.push({
              id: p.id + '.' + f.id,
              vertices: f.vertices.map((v) => v + offset) as [number, number, number],
            })
            byFace.push(papers[index])
          }
        }
        return { mesh, pose, ranks, side: (2 * radius * 0.72) / 0.93, t, paper: papers[0], byFace }
      },
    })),
  }
}

export function timeline(result: Result) {
  if ('placed' in result) return assemblyTimeline(result)
  const doc = result.lesson
  const {
    meshes: [mesh],
    operations,
  } = doc.geometry
  const paper = material(doc, [])
  let index = -1
  return {
    title: doc.metadata.title.en,
    paper,
    steps: doc.instructions.steps.map((step) => {
      if (step.runs.length) index++
      const current = index,
        op = operations[current]
      return {
        title: step.title.en,
        text: step.body.en,
        duration: step.runs.length ? op.durationMs : 2200,
        frame(progress: number): Frame {
          const t = step.runs.length ? progress : 1
          const marks = operations.slice(0, current + (t === 1 ? 1 : 0)).flatMap((o) => o.creases)
          return {
            mesh,
            op,
            pose: sample(mesh, op, t),
            side: paper.side,
            t,
            paper: { ...paper, marks },
            ranks: (t === 1 ? op.endLayerHint : op.startLayerHint).ranks,
          }
        },
      }
    }),
  }
}

export function metrics(result: Result) {
  const samples = Object.values(result.report.samples).flat().length
  if ('placed' in result) {
    return [
      'kind' in result.report.units[0] ? 'Rechecked saved assembly' : 'Compiled assembly',
      result.placed.length + ' sheets · ' + result.lesson.units.length + ' unit types',
      samples + ' sampled placements',
    ].join('\n')
  }
  const m = result.lesson.geometry.meshes[0],
    report = result.report
  return [
    'kind' in report ? 'Rechecked saved lesson' : 'Compiled instructions',
    m.vertices.length + ' vertices · ' + m.faces.length + ' triangles',
    samples + ' sampled poses',
    'Max strain ' + report.metrics.strain.value.toExponential(2),
    'Max seam gap ' + report.metrics.seamMm.value.toExponential(2) + ' mm',
  ].join('\n')
}
