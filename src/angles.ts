import type { Engine } from './engine.js'
import type { Operation } from './player.js'
import { unit, dot, sub } from './math.js'
import type { Vec } from './math.js'
import { ratio } from './kinematics.js'

const angle = (a: Vec, b: Vec) =>
  (Math.acos(Math.max(-1, Math.min(1, dot(unit(a), unit(b))))) * 180) / Math.PI

/** Measure directions from independent material landmarks on the resolved
 * endpoint. Angular constraints use unsigned magnitudes in degrees. */
export function angularResidual(e: Engine, m: Operation, pose: Vec[]) {
  if (m.kind !== 'coupled') return
  const h = e.size / 2
  const at = (x: number, y: number) => e.locate([x * h, y * h, 0], pose)
  if (m.joint === 'reverse') return Math.abs(angle([1, 0, 0], sub(at(1, 0), at(0, 0))) - m.degrees)
  if (m.joint === 'pleat') {
    const spine = (d: number) =>
      at((m.side * d * Math.SQRT2) / e.size, (-m.side * d * Math.SQRT2) / e.size)
    const { root, degrees } = m.bends.at(-1)!
    const before = m.bends.at(-2)?.root ?? 0
    const joint = spine(root)
    return Math.abs(angle(sub(joint, spine(before)), sub(at(m.side, -m.side), joint)) - degrees)
  }
  if (m.joint === 'wings') {
    return Math.max(
      ...[1, -1].map((s) =>
        Math.abs(angle([0, 1, 0], sub(at(s, s), at(s * ratio, s * ratio))) - m.degrees),
      ),
    )
  }
}
