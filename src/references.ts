import { halfFrame, local } from './pocket.js'
import { dot, flat, norm, orient, sub } from './math.js'
import type { Engine, Segment } from './engine.js'
import type { Lesson } from './player.js'
import type { UV, Vec } from './math.js'

/** Follow every new vertex on an established material segment. Coincidence
 * in the folded pose has no bearing on this test. */
export function subdivide(e: Engine, marks: Segment[]) {
  return marks.flatMap(({ segmentMm: [start, end], assignment }) => {
    const a: Vec = [...start, 0],
      b: Vec = [...end, 0],
      d = sub(b, a),
      length = norm(d)
    const candidates = e.rest
      .filter((p) => {
        const t = dot(sub(p, a), d)
        return (
          t > e.eps * length &&
          t < length * (length - e.eps) &&
          Math.abs(orient(a, b, p)) < e.eps * length
        )
      })
      .sort((p, q) => dot(sub(p, q), d))
    const chain = [start, ...candidates.map(flat), end]
    return chain.slice(1).map((p, i): Segment => ({ segmentMm: [chain[i], p], assignment }))
  })
}

/** Resolve the original boundary edges, oriented counterclockwise. */
export function boundary(lesson: Lesson) {
  const mesh = lesson.geometry.meshes[0]
  return Object.fromEntries(
    ['south', 'east', 'north', 'west'].map((name, i) => {
      const axis = (i + 1) % 2
      return [
        name,
        mesh.vertices
          .filter((v) => v.uvMm[axis] === mesh.vertices[i].uvMm[axis])
          .sort((a, b) => (i < 2 ? 1 : -1) * (a.uvMm[i % 2] - b.uvMm[i % 2]))
          .map((v) => v.id),
      ]
    }),
  )
}

/** Outputs are selections on the final common chart, including descendant
 * faces made by cuts after the authored operation. */
export function regions(lesson: Lesson, e: Engine, narrowings: Map<number, string>) {
  const {
    meshes: [mesh],
    operations,
  } = lesson.geometry
  const packets: Record<string, string[]> = {}
  const landmarks: Record<string, UV> = {}
  const size = lesson.sheets[0].widthMm
  const select = (test: (p: Vec, uv: UV, i: number) => boolean, pose: Vec[]) =>
    mesh.faces
      .filter((f) => f.vertices.some((i) => test(pose[i], mesh.vertices[i].uvMm, i)))
      .map((f) => f.id)
  for (const [k, m] of operations.entries()) {
    if (
      m.kind === 'hinge' &&
      m.angleDeg === 180 &&
      m.creases.length &&
      Math.abs(m.axisMm[0][0] * m.axisMm[1][1] - m.axisMm[1][0] * m.axisMm[0][1]) <= size * e.eps
    ) {
      const frame = halfFrame(m, 2 * e.eps)
      if (
        mesh.vertices.every((v, i) => {
          const [x, y] = local(frame, [...v.uvMm, 0])
          const [u, w, z] = local(frame, e.poses[k + 1][i])
          return Math.hypot(x - u, Math.abs(y) - w, z) < size * 1e-9
        })
      )
        packets[m.id + '.packet'] = mesh.faces.map((f) => f.id)
    }
    const parent = narrowings.get(k + 1)
    if (parent) {
      for (const [name, sign] of [
        ['left', -1],
        ['right', 1],
      ] as const) {
        packets[parent + '.' + name] = select(
          (p, [u, v]) => sign * (u - v) > size * 1e-9 && p[1] < (-size * 0.7) / Math.sqrt(8),
          e.poses[k + 1],
        )
      }
    }
    if (m.kind !== 'coupled') continue
    if (m.joint === 'pleat') {
      const { root, degrees } = m.bends.at(-1)!
      const slope = Math.tan((degrees * Math.PI) / 360)
      packets[m.id + '.tip'] = select(
        ([x, y], [u, v]) =>
          m.side * (u - v) > size * 1e-9 && -y - root - (m.side * x) / slope > size * 1e-9,
        m.reference,
      )
    }
    if (m.joint === 'wings' && !m.opening) {
      for (const [name, sign] of [
        ['front', 1],
        ['back', -1],
      ] as const) {
        packets[m.id + '.' + name] = select(
          (p, _, i) => m.sides[i] === sign && p[1] > size * 1e-9,
          m.reference,
        )
        const u = 0.5 + (sign * (2 - Math.SQRT2)) / 2
        landmarks[m.id + '.' + name + 'Root'] = [u, u]
      }
    }
  }
  return { packets, landmarks }
}
