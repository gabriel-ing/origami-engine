import { halfFrame } from './pocket.js'
import type { Engine, Segment } from './engine.js'
import { incidence } from './chart.js'
import {
  add,
  sub,
  mul,
  unit,
  rotation,
  orient,
  dot,
  cross,
  flat,
  norm,
  signedAngle,
} from './math.js'
import type { Vec } from './math.js'
import { fail } from './error.js'

export interface Vertex {
  kind: 'coupled'
  joint: 'vertex'
  packet?: boolean
  origin: Vec
  rays: Vec[]
  degrees: number
  ratio: number
}
const zero: Vec = [0, 0, 0]
const det = (a: Vec, b: Vec) => orient(zero, a, b)
export function sector(m: Vertex, p: Vec) {
  const v = sub(p, m.origin)
  return m.rays.findIndex((a, i) => det(a, v) >= -1e-10 && det(v, m.rays[(i + 1) % 4]) >= -1e-10)
}

// The fixed sector is A–B. Rays C and D rotate around B and A.
// On a flat-foldable vertex their half-angle tangents have constant
// ratio. Intersect the two cones at B's quarter turn to find both branches.
export function branches([a, b, c, d]: Vec[]) {
  const lifted = rotation([zero, b], 90)(c)
  const x = dot(lifted, d) - dot(c, d)
  const y = -2 * dot(lifted, cross(a, d))
  const z = dot(lifted, sub(mul(a, 2 * dot(a, d)), d)) - dot(c, d)
  const disc = y * y - 4 * x * z
  if (disc < -1e-10) return []
  const q = Math.sqrt(Math.max(0, disc))
  return (Math.abs(z) < 1e-12 ? [-x / y] : [(-y - q) / (2 * z), (-y + q) / (2 * z)]).filter(
    (k) => Number.isFinite(k) && Math.abs(k) > 1e-8,
  )
}
export function vertexPose(m: Vertex, t: number) {
  const [a, b, c, d] = m.rays
  const theta = m.degrees * t
  const alpha =
    Math.abs(theta) === 180
      ? Math.sign(m.ratio) * theta
      : (360 / Math.PI) * Math.atan(m.ratio * Math.tan((theta * Math.PI) / 360))
  const left = rotation([zero, b], theta),
    right = rotation([zero, a], -alpha)
  const u = left(c),
    v = right(d)
  return (p: Vec, start: Vec) => {
    const q = sub(p, m.origin)
    switch (sector(m, p)) {
      case 0:
        return start
      case 1:
        return add(m.origin, left(q))
      case 3:
        return add(m.origin, right(q))
      case 2:
        return add(m.origin, mul(add(mul(u, det(q, d)), mul(v, det(c, q))), 1 / det(c, d)))
      default:
        return fail('E_TARGET', 'A panel has no supporting sector.')
    }
  }
}
export function validVertex(m: Vertex, size: number) {
  const planar = (v: Vec) =>
    Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) && v[2] === 0
  if (
    (m.packet !== undefined && (m.packet !== true || m.degrees !== 180)) ||
    !planar(m.origin) ||
    Math.max(...m.origin.map(Math.abs)) >= size / 2 ||
    !Array.isArray(m.rays) ||
    m.rays.length !== 4 ||
    !m.rays.every((r) => planar(r) && Math.abs(norm(r) - 1) < 1e-9) ||
    !Number.isFinite(m.degrees) ||
    Math.abs(m.degrees) > 180 ||
    !m.degrees ||
    !Number.isFinite(m.ratio)
  )
    return false
  const [a, b, c, d] = m.rays
  return (
    m.rays.every((r, i) => det(r, m.rays[(i + 1) % 4]) > 1e-7) &&
    Math.abs(dot(a, b) + dot(c, d)) < 1e-9 &&
    branches(m.rays).some((r) => Math.abs(r - m.ratio) < 1e-9)
  )
}

export function dihedrals(m: Vertex, t: number) {
  const solve = vertexPose(m, t)
  const rays = m.rays.map((r) => sub(solve(add(m.origin, r), add(m.origin, r)), m.origin))
  const normals = rays.map((r, i) => unit(cross(r, rays[(i + 1) % 4])))
  return rays.map((r, i) => signedAngle(r, normals[(i + 3) % 4], normals[i]))
}
export function vertex(e: Engine, id: string, m: Vertex, ranks: number[]) {
  if (!validVertex(m, e.size)) fail('E_TARGET', 'Invalid four-ray linkage.')
  const reference = m.packet ? e.now : e.rest
  const assignments = dihedrals(m, 0.5)
  for (const ray of m.rays) e.split((p) => det(ray, sub(p, m.origin)), reference)
  const marks: Segment[] = []
  const region = (ring: number[]) =>
    sector(m, mul(ring.map((i) => reference[i]).reduce(add), 1 / ring.length))
  for (const { a, b, faces } of incidence(e.panels)) {
    if (faces.length !== 2 || region(faces[0].ring) === region(faces[1].ring)) continue
    const mid = sub(mul(add(reference[a], reference[b]), 0.5), m.origin)
    const i = m.rays.findIndex((r) => Math.abs(det(r, mid)) <= e.eps && dot(r, mid) > 0)
    if (i < 0) fail('E_SEAM', 'Missing ray at a shared edge.')
    const [x, y, z] = faces[0].ring.map((j) => reference[j])
    marks.push({
      segmentMm: [flat(e.rest[a]), flat(e.rest[b])],
      assignment: assignments[i] * orient(x, y, z) > 0 ? 'valley' : 'mountain',
    })
  }
  const top = Math.max(...e.panels.map((f) => f.ranks.at(-1)!))
  const order = [...new Set(e.panels.map((f) => f.ranks.at(-1)!))].sort((a, b) => a - b)
  if (m.packet && new Set(e.panels.map((f) => region(f.ring))).size !== 4)
    fail('E_TARGET', 'The pinch needs material in all four sectors.')
  for (const f of e.panels) {
    const i = region(f.ring)
    if (!m.packet && i !== 0 && f.ring.some((j) => norm(sub(e.now[j], e.rest[j])) > e.eps))
      fail('E_TRAPPED', 'A moving sector has already been folded.')
    // Reflection reverses the incoming stack in the two single-turn sectors.
    const old = f.ranks.at(-1)!
    const index = order.indexOf(old)
    const offset = i === 2 ? index : order.length - 1 - index
    const layer = m.packet ? (ranks[i] - 1) * order.length + 1 + offset : ranks[i]
    f.ranks.push(i === 0 ? old : top + layer)
  }
  const pose = vertexPose(m, 1)
  e.poses.push(reference.map((p, i) => pose(p, e.now[i])))
  e.motions.push({ ...m, id, creases: marks })
}

// The two bounding rays straddle the fixed sector. The tip bisects
// its complement. Kawasaki's condition determines the fourth ray.
export function pinch(
  e: Engine,
  id: string,
  origin: Vec,
  tip: Vec,
  angle: number,
  swing: 'left' | 'right',
  packet = true,
) {
  if (norm(sub(tip, origin)) <= e.eps) fail('E_TARGET', 'Choose a tip away from the pinch centre.')
  if (e.now.some((p) => Math.abs(p[2]) > e.eps)) fail('E_SUBSET', 'Pinch a flat packet.')
  const axis = unit(sub(tip, origin))
  const ray = (degrees: number) => rotation([zero, [0, 0, 1]], degrees)(axis)
  const right = swing === 'right'
  const rays = [
    ray(180 - angle / 2),
    ray(180 + angle / 2),
    ...(right ? [axis, ray(180 - angle)] : [ray(angle - 180), axis]),
  ]
  const ratios = branches(rays).sort((a, b) => a - b)
  const ratio = right ? ratios[0] : ratios.at(-1)!
  vertex(
    e,
    id,
    {
      kind: 'coupled',
      joint: 'vertex',
      origin,
      rays,
      degrees: 180,
      ratio,
      ...(packet ? { packet: true } : {}),
    },
    right ? [0, 1, 2, 3] : [0, 3, 2, 1],
  )
}
export function rabbitEar(e: Engine, id: string, tip: string, swing?: 'left' | 'right') {
  const signs: Record<string, number[]> = { sw: [1, 1], se: [-1, 1], ne: [-1, -1], nw: [1, -1] }
  const [x, y] = signs[tip]
  const p = (u: number, v: number): Vec => [(u - 0.5) * x * e.size, (v - 0.5) * y * e.size, 0]
  const r = 1 - Math.SQRT1_2
  const origin = p(r, r)
  if (swing) return pinch(e, id, origin, p(0, 0), 135, swing, false)
  const corners = [p(1, 0), p(0, 1), p(0, 0), p(r, 0)]
  if (x * y < 0) corners.splice(0, 4, corners[1], corners[0], corners[3], corners[2])
  const rays = corners.map((q) => unit(sub(q, origin)))
  const ratio = branches(rays).sort((a, b) => a - b)[x * y < 0 ? 1 : 0]
  vertex(
    e,
    id,
    { kind: 'coupled', joint: 'vertex', origin, rays, degrees: 180, ratio },
    x * y < 0 ? [0, 3, 2, 1] : [0, 1, 2, 3],
  )
}

export function swivel(e: Engine, id: string, target: string, angle: number) {
  const fold = e.motions.at(-2)
  const { x, y } = halfFrame(fold, e.eps)
  if (!fold || target !== fold.id + '.flap')
    fail('E_REF', 'Select the preceding half fold.', '', '/target')
  if (e.rest.some((p, i) => norm(sub(e.now[i], p)) > e.eps))
    fail('E_SUBSET', 'Start with an isolated half fold.')
  const a = (angle * Math.PI) / 180
  const arm = (sign: number) => add(mul(x, Math.cos(a)), mul(y, sign * Math.sin(a)))
  const rays = [arm(1), mul(x, -1), arm(-1), x]
  const ratio = branches(rays)[0]
  vertex(
    e,
    id,
    { kind: 'coupled', joint: 'vertex', origin: zero, rays, ratio, degrees: 180 },
    [0, 3, 2, 1],
  )
}

/** Fold a flat-foldable degree-four vertex. Rotate the ray order so the
 * fixed sector comes first, then choose the branch by all four signs. */
export function coordinate(
  e: Engine,
  id: string,
  origin: Vec,
  fixed: Vec,
  creases: { point: Vec; direction: 'mountain' | 'valley'; angleDeg?: number }[],
) {
  if (e.motions.length) fail('E_SUBSET', 'Start a vertex pattern on a fresh square.')
  const rays = creases.map(({ point }, i) => {
    if (norm(sub(point, origin)) <= e.eps)
      fail('E_REF', 'A ray needs a second point.', '', '/creases/' + i + '/through')
    return unit(sub(point, origin))
  })
  if (Math.max(...origin.map(Math.abs)) >= e.size / 2 - e.eps)
    fail('E_TARGET', 'Place the vertex inside the sheet.', '', '/center')
  if (
    rays.some((r, i) => det(r, rays[(i + 1) % 4]) <= 1e-7) ||
    Math.abs(dot(rays[0], rays[1]) + dot(rays[2], rays[3])) > 1e-9
  )
    fail(
      'E_TARGET',
      'The sectors cannot close flat.',
      'List rays counterclockwise with opposite sectors summing to 180°.',
      '/creases',
    )
  const p = sub(fixed, origin)
  const index = rays.findIndex((r, i) => det(r, p) > e.eps && det(p, rays[(i + 1) % 4]) > e.eps)
  if (index === -1)
    fail('E_AMBIGUOUS', 'Choose a fixed point strictly inside a sector.', '', '/fixed')
  const order = [0, 1, 2, 3].map((i) => (index + i) % 4)
  const targets = order.map((i) => creases[i])
  const directions = targets.map((c) => (c.direction === 'valley' ? 1 : -1))
  const driver = targets.findIndex((c) => c.angleDeg !== undefined)
  if (driver < 0) fail('E_TARGET', 'Set at least one crease angle.', '', '/creases')
  const axes = order.map((i) => rays[i])
  for (const ratio of branches(axes)) {
    const m: Vertex = {
      kind: 'coupled',
      joint: 'vertex',
      origin,
      rays: axes,
      ratio,
      degrees: directions[1] * 90,
    }
    if (!validVertex(m, e.size) || dihedrals(m, 1).some((a, i) => Math.sign(a) !== directions[i]))
      continue
    // Opposite joint angles have the same magnitude. The even pair
    // uses the linkage ratio, the odd pair is driven directly.
    const requested = targets[driver].angleDeg!
    m.degrees =
      directions[1] *
      (driver % 2
        ? requested
        : (360 / Math.PI) * Math.atan(Math.tan((requested * Math.PI) / 360) / Math.abs(ratio)))
    const angles = dihedrals(m, 1)
    for (const [i, c] of targets.entries())
      if (c.angleDeg !== undefined && Math.abs(angles[i] - directions[i] * c.angleDeg) > 1e-5)
        fail(
          'E_TARGET',
          'The requested crease angles are incompatible.',
          'Remove the conflicting angle or change its target.',
          '/creases/' + order[i] + '/angleDeg',
        )
    vertex(e, id, m, [0, 0, 0, 0])
    return
  }
  fail(
    'E_TARGET',
    'No folding branch satisfies all mountain and valley assignments.',
    'Check the crease order and directions.',
    '/creases',
  )
}
