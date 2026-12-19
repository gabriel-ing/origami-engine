import { add, sub, mix, norm, cross, dot, unit, mul, orient } from './math.js'
import type { Vec } from './math.js'
import { fail } from './error.js'

function bounds(tri: Vec[]) {
  const [a, b, c] = tri
  const low = [0, 1, 2].map((i) => Math.min(a[i], b[i], c[i]))
  const high = [0, 1, 2].map((i) => Math.max(a[i], b[i], c[i]))
  const n = unit(cross(sub(b, a), sub(c, a)))
  return { tri, low, high, n }
}
type Box = ReturnType<typeof bounds>
function slice(a: Box, b: Box, axis: Vec, eps: number) {
  const [p, q, r] = a.tri
  const origin = b.tri[0]
  const x = dot(sub(p, origin), b.n),
    y = dot(sub(q, origin), b.n),
    z = dot(sub(r, origin), b.n)
  if (Math.min(x, y, z) >= -eps || Math.max(x, y, z) <= eps) return
  const distances = [x, y, z]
  const values: number[] = []
  distances.forEach((d, i) => {
    const j = (i + 1) % 3,
      e = distances[j]
    if (d === 0) values.push(dot(a.tri[i], axis))
    if (d * e < 0) values.push(dot(mix(a.tri[i], a.tri[j], d / (d - e)), axis))
  })
  return [Math.min(...values), Math.max(...values)]
}

/** Test intersection of both relative interiors. Shared edges, tangent
 * contacts and coplanar overlaps cannot pass the strict straddling tests. */
function penetrates(a: Box, b: Box, eps: number) {
  const axis = cross(a.n, b.n)
  // Flat packets dominate the sweep. Skip hypot when even the upper
  // bound sqrt(3) * max(abs(component)) is below the parallel tolerance.
  if (Math.max(Math.abs(axis[0]), Math.abs(axis[1]), Math.abs(axis[2])) < 5e-13) return false
  const length = norm(axis)
  if (length < 1e-12) return false
  const u = mul(axis, 1 / length),
    x = slice(a, b, u, eps)
  if (!x) return false
  const y = slice(b, a, u, eps)
  return !!y && Math.min(x[1], y[1]) - Math.max(x[0], y[0]) > eps
}
export function transverse(a: Vec[], b: Vec[], eps: number) {
  return penetrates(bounds(a), bounds(b), eps)
}

/** Interior witness of positive-area overlap in the flat working plane.
 * Clip against all three oriented half-planes, then average the vertices. */
function witness(a: Vec[], b: Vec[], eps: number) {
  let poly = a
  const sign = Math.sign(orient(b[0], b[1], b[2]))
  for (let i = 0; i < 3 && poly.length; i++) {
    const x = b[i],
      y = b[(i + 1) % 3]
    const next: Vec[] = []
    poly.forEach((p, j) => {
      const q = poly[(j + 1) % poly.length]
      const u = sign * orient(x, y, p),
        v = sign * orient(x, y, q)
      if (u >= 0) next.push(p)
      if (u * v < 0) next.push(mix(p, q, u / (u - v)))
    })
    poly = next
  }
  if (poly.length < 3) return
  const center = mul(poly.reduce(add), 1 / poly.length)
  if (
    [a, b].some((tri) =>
      tri.some((p, i) => {
        const q = tri[(i + 1) % 3]
        return Math.abs(orient(p, q, center)) <= eps * norm(sub(q, p))
      }),
    )
  )
    return
  return center
}

function height([a, b, c]: Vec[], ids: number[], pose: Vec[], p: Vec) {
  const w = orient(a, b, c)
  return (
    (orient(p, b, c) * pose[ids[0]][2] +
      orient(a, p, c) * pose[ids[1]][2] +
      orient(a, b, p) * pose[ids[2]][2]) /
    w
  )
}
export function contacts(
  tris: number[][],
  pose: Vec[],
  eps: number,
  budget: { pairs: number },
  ranks?: number[],
  near?: Vec[],
) {
  const boxes = tris.map((ids, i) => ({ ...bounds(ids.map((j) => pose[j])), i }))
  // Sweep along the least crowded projection. A long folded packet can
  // otherwise spend the entire pair budget on disjoint triangles.
  function candidates(axis: number) {
    const sorted = boxes.slice().sort((a, b) => a.low[axis] - b.low[axis])
    let count = 0
    for (const [i, box] of sorted.entries()) {
      let lo = i + 1,
        hi = sorted.length
      while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if (sorted[mid].low[axis] <= box.high[axis] + eps) lo = mid + 1
        else hi = mid
      }
      count += lo - i - 1
    }
    return { axis, sorted, count }
  }
  const x = candidates(0),
    y = candidates(1)
  let best = x.count <= y.count ? x : y
  if (boxes.some((b) => b.high[2] > eps || b.low[2] < -eps)) {
    const z = candidates(2)
    if (z.count < best.count) best = z
  }
  const { axis: sweep, sorted } = best
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j]
      if (b.low[sweep] > a.high[sweep] + eps) break
      if (--budget.pairs < 0)
        fail(
          'E_INDETERMINATE',
          'Contact pair budget exhausted.',
          'Reduce the number of steps or crossing creases.',
        )
      if (
        a.low[0] > b.high[0] + eps ||
        a.high[0] < b.low[0] - eps ||
        a.low[1] > b.high[1] + eps ||
        a.high[1] < b.low[1] - eps ||
        a.low[2] > b.high[2] + eps ||
        a.high[2] < b.low[2] - eps
      )
        continue
      if (penetrates(a, b, eps))
        fail(
          'E_CONTACT',
          'Faces f' + a.i + ' and f' + b.i + ' intersect.',
          'Change the hinge or moving packet.',
        )
      if (!ranks) continue
      const order = Math.sign(ranks[a.i] - ranks[b.i])
      if (order && !near) continue
      // A tilted packet can retain contact even at a vertical pose. Drop
      // the dominant normal component before clipping in its local chart.
      if (
        Math.abs(dot(a.n, b.n)) < 1 - 1e-10 ||
        b.tri.some((v) => Math.abs(dot(a.n, sub(v, a.tri[0]))) > eps)
      )
        continue
      const magnitudes = a.n.map(Math.abs)
      const axis = magnitudes.indexOf(Math.max(...magnitudes))
      const project = ([x, y, z]: Vec): Vec =>
        axis === 0 ? [y, z, x] : axis === 1 ? [z, x, y] : [x, y, z]
      const p = witness(
        axis === 2 ? a.tri : a.tri.map(project),
        axis === 2 ? b.tri : b.tri.map(project),
        eps,
      )
      if (!p) continue
      if (!order)
        fail('E_LAYER_ENCODING', 'Unordered overlap between f' + a.i + ' and f' + b.i + '.')
      if (near && axis === 2 && a.tri.every((v) => Math.abs(v[2]) <= eps)) {
        const dz = height(a.tri, tris[a.i], near, p) - height(b.tri, tris[b.i], near, p)
        if (order * dz < -eps)
          fail(
            'E_LAYER_CYCLE',
            'Landing order contradicts motion of f' + a.i + ' and f' + b.i + '.',
            'Check the direction of the moving layers.',
          )
      }
    }
  }
}
