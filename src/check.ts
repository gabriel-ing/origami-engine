import { angularResidual } from './angles.js'
import { contacts } from './contact.js'
import { fail, FoldError } from './error.js'
import { norm, sub, orient, mix } from './math.js'
import type { Vec } from './math.js'
import { sample } from './player.js'
import type { Lesson } from './player.js'
import type { Chart } from './chart.js'

/** Midpoint sagitta controls refinement. This is a sampling strategy, never
 * a proof that the unsampled parts of an interval are contact-free. */
function times(evaluate: (t: number) => Vec[], size: number, minimumDepth: number) {
  const result = [0]
  function visit(a: number, b: number, p: Vec[], q: Vec[], depth: number) {
    const t = (a + b) / 2,
      r = evaluate(t)
    if (
      depth < minimumDepth ||
      r.some((v, i) => norm(sub(v, mix(p[i], q[i], 0.5))) > size * 0.004)
    ) {
      if (depth >= 10) fail('E_INDETERMINATE', 'Motion sampling limit reached.')
      visit(a, t, p, r, depth + 1)
      visit(t, b, r, q, depth + 1)
    } else result.push(t, b)
  }
  visit(0, 1, evaluate(0), evaluate(1), 0)
  return result
}

export function check(lesson: Lesson, e: Chart, targetErrors?: Map<string, number>) {
  const {
    meshes: [mesh],
    operations,
  } = lesson.geometry
  const tris = mesh.faces.map((f) => f.vertices)
  const area = tris.reduce((sum, [a, b, c]) => {
    const d = orient(e.rest[a], e.rest[b], e.rest[c])
    if (!(d > 0)) fail('E_STRAIN', 'Degenerate or reversed material triangle.')
    return sum + d / 2
  }, 0)
  const areaError = Math.abs(area / e.size ** 2 - 1)
  if (areaError > 1e-6) fail('E_STRAIN', 'Incorrect material area.')
  const lengths = e.panels.flatMap((f) =>
    f.ring.flatMap((a, i) =>
      f.ring.slice(i + 1).map((b) => ({ a, b, len: norm(sub(e.rest[a], e.rest[b])) })),
    ),
  )
  if (lengths.some((x) => x.len <= e.eps))
    fail('E_STRAIN', 'Degenerate material edge.', 'Move the crease away from a nearby vertex.')
  const budget = { pairs: 20000000 }
  const metrics = {
    strain: { value: 0, step: '' },
    seamMm: { value: 0, step: '' },
    angleDeg: { value: 0, step: '' },
    targetMm: { value: 0, step: '' },
  }
  function measure(
    name: keyof typeof metrics,
    value: number,
    step: string,
    limit: number,
    code: string,
  ) {
    if (!(value <= limit))
      fail(
        code,
        name + ' exceeded tolerance at ' + step + '.',
        'Check the crease and packet geometry.',
      )
    if (value > metrics[name].value || !metrics[name].step) metrics[name] = { value, step }
  }
  const samples: Record<string, number[]> = {}
  for (const [i, m] of operations.entries()) {
    let progress = 0
    try {
      const evaluate = (t: number) => {
        progress = t
        return sample(mesh, m, t)
      }
      const list = times(evaluate, e.size, m.kind === 'coupled' && m.joint === 'vertex' ? 4 : 2)
      samples[m.id] = list
      if (targetErrors?.has(m.id))
        measure('targetMm', targetErrors.get(m.id)!, m.id, e.size * 1e-5, 'E_TARGET')
      const fixed = new Set<number>()
      if (m.kind === 'hinge') {
        const moving = new Set(m.movingFaces)
        for (const f of mesh.faces) if (!moving.has(f.id)) for (const j of f.vertices) fixed.add(j)
      }
      for (const t of list) {
        const p = evaluate(t)
        for (const { a, b, len } of lengths)
          measure('strain', Math.abs(norm(sub(p[a], p[b])) / len - 1), m.id, 1e-5, 'E_STRAIN')
        for (const j of fixed)
          measure('seamMm', norm(sub(p[j], m.startPositionsMm[j])), m.id, e.size * 1e-6, 'E_SEAM')
        if (t === 1) {
          const angle = angularResidual(e, m, p)
          if (angle !== undefined) measure('angleDeg', angle, m.id, 0.1, 'E_TARGET')
        }
        const boundary = t === 0 || t === 1
        if (boundary) {
          // Saved lessons have no planner poses. Check each motion against its
          // recorded start and the following motion's start where available.
          const ref = e.poses[i + t] ?? operations[i + t]?.startPositionsMm
          if (ref)
            p.forEach((v, j) =>
              measure('seamMm', norm(sub(v, ref[j])), m.id, e.size * 1e-6, 'E_SEAM'),
            )
        }
        const ranks = t === 1 ? m.endLayerHint.ranks : m.startLayerHint.ranks
        const near =
          boundary && m.kind !== 'rigid' ? sample(mesh, m, t === 0 ? 0.00001 : 0.99999) : undefined
        contacts(tris, p, e.size * 1e-9, budget, ranks, near)
      }
    } catch (err) {
      if (err instanceof FoldError) {
        err.step = m.id
        err.progress = progress
      }
      throw err
    }
  }
  return { contact: 'sampled' as const, samples, metrics, areaError }
}
