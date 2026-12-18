export type Vec = [number, number, number]
export type UV = [number, number]
export type Axis = [Vec, Vec]
export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k]
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const norm = (a: Vec) => Math.hypot(...a)
export const unit = (a: Vec) => mul(a, 1 / norm(a))
export const mix = (a: Vec, b: Vec, t: number) => add(a, mul(sub(b, a), t))
export const orient = (a: Vec, b: Vec, c: Vec) => cross(sub(b, a), sub(c, a))[2]
export const flat = (a: Vec): UV => [a[0], a[1]]
export const edges = (ring: number[]) => ring.map((a, i) => [a, ring[(i + 1) % ring.length]])
export const key = (a: number, b: number) => (a < b ? a + ':' + b : b + ':' + a)

/** Signed angle between two vectors perpendicular to a directed unit axis. */
export const signedAngle = (axis: Vec, from: Vec, to: Vec) =>
  (Math.atan2(dot(axis, cross(from, to)), dot(from, to)) * 180) / Math.PI

/** Rodrigues rotation. A half turn has an exactly zero sine. */
export function rotation([a, b]: Axis, degrees: number) {
  const d = unit(sub(b, a)),
    theta = (degrees * Math.PI) / 180
  const c = Math.cos(theta),
    s = degrees % 180 === 0 ? 0 : Math.sin(theta)
  return (p: Vec) => {
    const r = sub(p, a)
    return add(a, add(add(mul(r, c), mul(cross(d, r), s)), mul(d, dot(d, r) * (1 - c))))
  }
}

/** Separating axis test for convex polygons in the working plane. Touch is allowed. */
export function overlap(a: Vec[], b: Vec[], eps: number) {
  const separated = (p: Vec[], q: Vec[]) =>
    p.some((v, i) => {
      const d = sub(p[(i + 1) % p.length], v),
        n = unit([-d[1], d[0], 0])
      const r = p.map((x) => dot(x, n)),
        t = q.map((x) => dot(x, n))
      return Math.max(...r) <= Math.min(...t) + eps || Math.max(...t) <= Math.min(...r) + eps
    })
  return !separated(a, b) && !separated(b, a)
}
