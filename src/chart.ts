import { edges, key, mix, norm, orient, sub, add, mul } from './math.js'
import type { Vec } from './math.js'
import { fail } from './error.js'

export interface Panel {
  ring: number[]
  ranks: number[]
  moving: Set<number>
}

export function incidence(panels: Panel[]) {
  const map = new Map<string, { a: number; b: number; faces: Panel[] }>()
  for (const face of panels)
    for (const [a, b] of edges(face.ring)) {
      const id = key(a, b)
      if (!map.has(id)) map.set(id, { a, b, faces: [] })
      map.get(id)!.faces.push(face)
    }
  return [...map.values()]
}

/** A common refinement of all endpoint meshes. Every cut is a chord of a
 * convex panel. The same material edge parameter splits every earlier pose. */
export class Chart {
  poses: Vec[][]
  panels: Panel[] = [{ ring: [0, 1, 2, 3], ranks: [0], moving: new Set() }]
  readonly eps: number
  constructor(readonly size: number) {
    if (!Number.isFinite(size) || size < 1 || size > 10000) fail('E_SCHEMA', 'Invalid side length.')
    this.eps = size * 1e-10
    const h = size / 2
    this.poses = [
      [
        [-h, -h, 0],
        [h, -h, 0],
        [h, h, 0],
        [-h, h, 0],
      ],
    ]
  }
  get rest() {
    return this.poses[0]
  }
  get now() {
    return this.poses.at(-1)!
  }
  contains(face: Panel, p: Vec) {
    return edges(face.ring).every(
      ([i, j]) =>
        orient(this.rest[i], this.rest[j], p) >= -this.eps * norm(sub(this.rest[i], this.rest[j])),
    )
  }
  triangles(face: Panel) {
    const [a, ...others] = face.ring
    return others.slice(1).map((c, i) => [a, others[i], c])
  }
  locate(p: Vec, pose = this.now) {
    for (const face of this.panels)
      if (this.contains(face, p)) {
        for (const tri of this.triangles(face)) {
          const [a, b, c] = tri.map((i) => this.rest[i]),
            det = orient(a, b, c)
          const v = orient(a, p, c) / det,
            w = orient(a, b, p) / det
          if (Math.min(v, w, 1 - v - w) < -1e-7) continue
          const [x, y, z] = tri.map((i) => pose[i])
          return add(x, add(mul(sub(y, x), v), mul(sub(z, x), w)))
        }
      }
    return fail('E_REF', 'Point outside the material chart.')
  }
  split(distance: (p: Vec, index: number) => number, reference = this.now) {
    const cache = new Map<string, number>()
    const signed = reference.map((p, i) => {
      const d = distance(p, i)
      return Math.abs(d) <= this.eps ? 0 : d
    })
    this.panels = this.panels.flatMap((face) => {
      const pos: number[] = [],
        neg: number[] = []
      for (const [a, b] of edges(face.ring)) {
        if (signed[a] >= 0) pos.push(a)
        if (signed[a] <= 0) neg.push(a)
        if (signed[a] * signed[b] >= 0) continue
        const id = key(a, b)
        if (!cache.has(id)) {
          cache.set(id, this.rest.length)
          const t = signed[a] / (signed[a] - signed[b])
          for (const pose of this.poses) pose.push(mix(pose[a], pose[b], t))
        }
        pos.push(cache.get(id)!)
        neg.push(cache.get(id)!)
      }
      if (pos.length < 3 || neg.length < 3) return [face]
      return [neg, pos].map((ring) => ({
        ring,
        ranks: face.ranks.slice(),
        moving: new Set(face.moving),
      }))
    })
    if (this.rest.length > 2000 || this.panels.reduce((n, f) => n + f.ring.length - 2, 0) > 3000)
      fail('E_OUTPUT', 'Mesh exceeds Fold Studio limits.', 'Reduce the number of crossing folds.')
  }
}
