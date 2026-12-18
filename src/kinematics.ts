import { add, mul, sub, orient, unit, rotation } from './math.js'
import type { Vec } from './math.js'

export type Joint = 'waterbomb' | 'square' | 'petal' | 'squash'
const O: Vec = [0, 0, 0]

/** Solve the two fixed 45 degree sector constraints for each intermediate
 * radial ray. The symmetric branch keeps both inside pleats between covers. */
export function square(t: number, waterbomb = false) {
  const theta = (t * Math.PI) / 2,
    k = t === 1 ? 0 : Math.cos(theta),
    u = Math.sin(theta)
  const v = u * Math.sqrt(1 + k * k),
    c = u * v
  const left: Vec = [k * k, -v, 0],
    front: Vec = [0, -u, k]
  // Factor k out of the cross product to keep the limiting normal at closure.
  const normal = unit([v, k * k, u * k])
  const mid = add(
    mul(add(front, left), Math.SQRT1_2 / (1 + c)),
    mul(normal, Math.sqrt(c / (1 + c))),
  )
  const tilt = rotation([O, [1, 0, 0]], -90 * (1 - t)),
    spin = rotation([O, [0, 0, 1]], (waterbomb ? 0 : -45) * (1 - t))
  return ([x, y]: Vec) => {
    const a = waterbomb ? x : (x - y) * Math.SQRT1_2,
      b = waterbomb ? y : (x + y) * Math.SQRT1_2
    const m = Math.min(Math.abs(a), Math.abs(b))
    const r = add(
      mul(mid, m * Math.SQRT2),
      add(mul(left, Math.abs(a) - m), mul(front, Math.abs(b) - m)),
    )
    return spin(tilt([r[0] * Math.sign(a), r[1], r[2] * Math.sign(b)]))
  }
}

export const ratio = 2 - Math.SQRT2
/** Closed-form intersection of three spheres about the guide root, stationary
 * inner tip and lifting tip. In the limiting flat states choose the branch
 * continuous with the open wall. Coordinates are relative to the closed apex. */
export function petal(t: number, a: number) {
  const r = ratio * a,
    b = 2 * a - r,
    h = (Math.PI * t) / 2
  const cos = t === 1 ? 0 : Math.cos(h),
    sin = Math.sin(h),
    q = (b * cos) / r,
    v = (2 * b * cos) / (1 + q * q)
  const tip: Vec = [0, -r - b * (2 * cos * cos - 1), 2 * b * sin * cos]
  const old: Vec = [0, -2 * a, 0]
  return (p: Vec, rank: number): Vec => {
    if (rank !== 3 && rank !== 1) return p
    const sign = p[0] < 0 ? -1 : 1
    const root: Vec = [sign * r, -r, 0],
      wall: Vec = [sign * a, -a, 0]
    const w = orient(root, p, old) / orient(root, wall, old)
    if (w > 0) {
      const l = orient(root, wall, p) / orient(root, wall, old)
      const dest: Vec = [sign * q * v, -r - v * cos, v * sin]
      return add(root, add(mul(sub(dest, root), w), mul(sub(rank === 3 ? tip : old, root), l)))
    }
    if (rank === 1 || p[1] >= -r) return p
    return add(p, mul(sub(tip, old), (-r - p[1]) / b))
  }
}

/** Four-ray spherical linkage about a point on a straight spine. At full
 * opening the two solution branches coincide, allowing the point to invert. */
export function reverse(t: number, degrees: number, outside: boolean) {
  const h = Math.PI * Math.min(t, 1 - t),
    c = t === 0.5 ? 0 : Math.cos(h),
    s = Math.sin(h)
  const slope = (outside ? -1 : 1) * Math.tan((degrees * Math.PI) / 360)
  const q = t <= 0.5 ? 0 : slope * c
  const dx = (-2 * q * q) / (1 + q * q),
    dy = (2 * q) / (1 + q * q)
  return ([x, y]: Vec): Vec => {
    const distance = Math.max(0, x - Math.abs(y) / slope)
    return [x + distance * dx, Math.abs(y) * c + distance * dy, -y * s]
  }
}

export type Bend = { root: number; degrees: number }
export type Pleat = {
  kind: 'coupled'
  joint: 'pleat'
  side: number
  bends: Bend[]
  reference: Vec[]
}

/** A chain of inversions in a pleated packet. Coordinates are measured on
 * the straight pre-inversion spine. Each reflected sector reverses the
 * transverse direction for the next sector. */
export function pleat(t: number, m: Pleat) {
  const h = Math.PI * Math.min(t, 1 - t),
    c = t === 0.5 ? 0 : Math.cos(h),
    s = Math.sin(h)
  let theta = 0
  const changes = m.bends.map(({ root, degrees }, i) => {
    const slope = Math.tan((degrees * Math.PI) / 360)
    const old = theta
    if (i < m.bends.length - 1 || t > 0.5) theta += (i % 2 ? -1 : 1) * 2 * Math.atan(slope * c)
    return { root, slope, dx: Math.cos(theta) - Math.cos(old), dy: Math.sin(theta) - Math.sin(old) }
  })
  return (uv: [number, number], p: Vec, i: number): Vec => {
    const [u, v] = uv
    if (m.side * (u - v) <= 0 || Math.abs(u - v) < 1e-10) return p
    const [x, y] = m.reference[i],
      width = m.side * x
    let down = -y,
      out = width * c
    for (const { root, slope, dx, dy } of changes) {
      const length = Math.max(0, -y - root - width / slope)
      down += length * dx
      out += length * dy
    }
    return [m.side * out, -down, Math.sign(u + v) * width * s]
  }
}

/** Squash a quarter-sheet pocket. The back diagonal stays pinned, the
 * other rotates about the upright hinge, and the rim bisects their arc. */
export function squash(t: number) {
  const s = Math.sin((t * Math.PI) / 2),
    c = t === 1 ? 0 : Math.cos((t * Math.PI) / 2)
  const rim: Vec = [-c * c, s * s, Math.SQRT2 * s * c]
  const right: Vec = [(3 * s * s - 1) / (1 + s * s), 1, (2 * Math.SQRT2 * s * c) / (1 + s * s)]
  return ([x, y]: Vec): Vec => {
    if (x <= 0) return [x, Math.abs(y), 0]
    const diagonal: Vec = y >= 0 ? right : [-1, 1, 0]
    const u = Math.min(x, Math.abs(y))
    return add(mul(diagonal, u), add(mul(rim, x - u), [0, Math.abs(y) - u, 0]))
  }
}
