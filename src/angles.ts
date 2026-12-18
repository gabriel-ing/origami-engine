import { identity, reach, local } from './pocket.js'
import type { Chart } from './chart.js'
import type { Operation } from './player.js'
import { dihedrals } from './radial.js'
import { add, mul, unit, dot, sub, cross, norm, signedAngle } from './math.js'
import type { Vec } from './math.js'
import { ratio } from './kinematics.js'

const angle = (a: Vec, b: Vec) =>
  (Math.acos(Math.max(-1, Math.min(1, dot(unit(a), unit(b))))) * 180) / Math.PI

/** Measure directions from independent material landmarks on the resolved
 * endpoint. Angular constraints use unsigned magnitudes in degrees. */
export function angularResidual(e: Chart, m: Operation, pose: Vec[]) {
  if (m.kind === 'hinge' && Math.abs(m.angleDeg) < 180) {
    const [a, b] = m.axisMm,
      axis = unit(sub(b, a))
    // The most displaced vertex gives the longest available lever arm.
    let index = 0,
      distance = 0
    for (const [i, p] of pose.entries()) {
      const d = norm(sub(p, m.startPositionsMm[i]))
      if (d > distance) {
        distance = d
        index = i
      }
    }
    const radial = (p: Vec) => cross(axis, sub(p, a))
    return Math.abs(
      signedAngle(axis, radial(m.startPositionsMm[index]), radial(pose[index])) - m.angleDeg,
    )
  }
  if (m.kind !== 'coupled') return
  const h = e.size / 2
  const at = (x: number, y: number) => e.locate([x * h, y * h, 0], pose)
  if (m.joint === 'vertex' && Math.abs(m.degrees) < 180) {
    const centre = e.locate(m.origin, pose)
    const rays = m.rays.map((r) => {
      const length = Math.min(
        ...[0, 1].map((i) => (r[i] === 0 ? Infinity : (Math.sign(r[i]) * h - m.origin[i]) / r[i])),
      )
      return unit(sub(e.locate(add(m.origin, mul(r, length * 0.75)), pose), centre))
    })
    const normals = rays.map((r, i) => unit(cross(r, rays[(i + 1) % 4])))
    const target = dihedrals(m, 1)
    return Math.max(
      ...rays.map((r, i) => Math.abs(signedAngle(r, normals[(i + 3) % 4], normals[i]) - target[i])),
    )
  }
  if (m.joint === 'spine') {
    // Splitting the two walls creates a material vertex at each root.
    // Measure the turn against the preceding straight section.
    const { root, degrees } = m.bends.at(-1)!
    const spine = m.reference
      .map((p, i) => ({ i, point: local(m.frame, p) }))
      .filter(({ point }) => Math.abs(point[1]) < e.eps * 4)
      .sort((a, b) => a.point[0] - b.point[0])
    const pivot = spine.find(({ point }) => Math.abs(point[0] - root) < e.eps * 4)
    const before = spine
      .slice()
      .reverse()
      .find(({ point }) => point[0] < root - e.eps * 4)
    const tip = spine.at(-1)
    if (!pivot || !before || !tip || tip.point[0] <= root + e.eps) return Infinity
    return Math.abs(
      angle(sub(pose[pivot.i], pose[before.i]), sub(pose[tip.i], pose[pivot.i])) -
        Math.abs(degrees),
    )
  }
  if (m.joint === 'reverse') {
    const f = m.frame ?? identity
    const tip = e.locate(mul(f.x, reach(f, e.size)), pose)
    return Math.abs(angle(f.x, sub(tip, e.locate(f.origin, pose))) - m.degrees)
  }
  if (m.joint === 'pleat') {
    const spine = (d: number) =>
      at((m.side * d * Math.SQRT2) / e.size, (-m.side * d * Math.SQRT2) / e.size)
    const { root, degrees } = m.bends.at(-1)!
    const before = m.bends.at(-2)?.root ?? 0
    const joint = spine(root)
    return Math.abs(angle(sub(joint, spine(before)), sub(at(m.side, -m.side), joint)) - degrees)
  }
  if (m.joint === 'star') {
    const elevation = (theta: number) =>
      angle([0, 0, 1], sub(at(0.5 * Math.cos(theta), 0.5 * Math.sin(theta)), at(0, 0))) - 90
    return Math.abs((elevation(0) + elevation(Math.PI / m.points)) / 2 - m.degrees)
  }
  if (m.joint === 'miura') {
    const ray = sub(at(-1 + 1 / m.columns, -1 + 1 / m.rows), at(-1, -1 + 1 / m.rows))
    return Math.abs(angle([1, 0, 0], ray) - m.degrees)
  }
  if (m.joint === 'wings') {
    if (m.bends) {
      const bend = m.bends.at(-1)!
      const root = bend.side * (ratio + (1 - ratio) * bend.at)
      return Math.abs(
        angle([0, 1, 0], sub(at(bend.side, bend.side), at(root, root))) - bend.degrees,
      )
    }
    return Math.max(
      ...[1, -1].map((s) =>
        Math.abs(angle([0, 1, 0], sub(at(s, s), at(s * ratio, s * ratio))) - m.degrees),
      ),
    )
  }
}
