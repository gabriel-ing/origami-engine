import { add, cross, dot, mul, norm, orient, rotation, sub, unit } from './math.js'
import type { Vec, UV } from './math.js'
import { fail } from './error.js'
import type { Engine, Segment } from './engine.js'
import { incidence } from './chart.js'
import type { Step } from './source.js'

export interface Fan {
  kind: 'coupled'
  joint: 'fan'
  action: 'gather' | 'lift' | 'close'
  petals: number[]
  size: number
}
export const tips = ['east', 'north', 'west', 'south']
const pi = Math.PI,
  delta = pi / 8,
  b = 1 - Math.SQRT1_2,
  r = 1 - b,
  w = Math.SQRT2 - 1
const zero: Vec = [0, 0, 0]
const root: Vec = [b, -r, 0],
  foot: Vec = [0, -r, 0],
  tip: Vec = [0, -1, 0],
  corner: Vec = [0, -Math.SQRT2, 0],
  wall: Vec = [w, -1, 0]
const triangles = [
  [0, 1, 2],
  [1, 3, 2],
  [2, 3, 4],
  [2, 4, 5],
  [0, 2, 5],
]
const flat = [zero, foot, root, tip, wall, corner]
const chart: Vec[] = [zero, [r, 0, 0], [r, b, 0], [1, 0, 0], [1, w, 0], [1, 1, 0]]
function material(i: number, [a, c]: Vec): Vec {
  const j = Math.floor((i + 1) / 2) % 4
  const d = i % 2 ? -c : c
  return [
    [a, d, 0],
    [-d, a, 0],
    [-a, -d, 0],
    [d, -a, 0],
  ][j] as Vec
}
function locate([x, y]: number[], h: number) {
  const u = x / h,
    v = y / h
  const i = Math.floor((Math.atan2(v, u) + 2 * pi) / (2 * delta)) % 8
  const p: Vec = [Math.max(Math.abs(u), Math.abs(v)), Math.min(Math.abs(u), Math.abs(v)), 0]
  for (const [j, [a, c, d]] of triangles.entries()) {
    const det = orient(chart[a], chart[c], chart[d])
    const l = orient(chart[a], p, chart[d]) / det,
      q = orient(chart[a], chart[c], p) / det
    if (Math.min(l, q, 1 - l - q) >= -1e-8) return { i, j, a, c, d, l, q }
  }
  return fail('E_REF', 'Point outside the fan.')
}

// Intersect three spheres around the guide root, fixed corner and moving
// edge midpoint. Choose the branch that lifts the wall with the tip.
function lifted(t: number): Vec[] {
  if (t === 0) return flat
  const m: Vec = [0, -r - b * Math.cos(t * pi), t === 1 ? 0 : b * Math.sin(t * pi)]
  if (t === 1) return [zero, foot, root, m, [0, -2 * w, 0], corner]
  const u = sub(corner, root),
    v = sub(m, root),
    p = sub(wall, root)
  const a = dot(u, u),
    c = dot(u, v),
    d = dot(v, v),
    det = a * d - c * c
  const x = dot(u, p),
    y = dot(sub(tip, root), p)
  const middle = mul(add(mul(u, x * d - y * c), mul(v, y * a - x * c)), 1 / det)
  const offset = Math.sqrt(Math.max(0, dot(p, p) - dot(middle, middle)))
  return [zero, foot, root, m, add(root, sub(middle, mul(unit(cross(u, v)), offset))), corner]
}

// Open one pair of leaves into a plane. All other leaves stay in the
// opposite half-space, preserving the circular order around the spine.
function azimuth(i: number, j: number) {
  if (j < 0) return (2 * i + 1) * delta
  const k = (i - 2 * j + 9) % 8
  return (k === 0 ? 0 : pi + ((k - 1) * pi) / 7) + Math.floor((i - 2 * j + 1) / 8) * 2 * pi
}
export function fanPose(m: Fan, t: number) {
  const h = m.size / 2,
    current = m.petals.at(-1) ?? -1,
    previous = m.petals.at(-2) ?? -1
  const tilt = rotation([zero, [1, 0, 0]], 90 * t)
  const theta = (t * pi) / 2,
    beta = 2 * Math.atan(Math.tan(theta / 2) * Math.tan(pi / 4 - delta / 2))
  const points = Array.from({ length: 8 }, (_, i) => {
    if (m.action === 'gather') {
      // Keep the angle between a main ray and either neighbouring ray at π/8.
      const ray = (phase: number, pitch: number): Vec => [
        Math.cos(phase) * Math.cos(pitch),
        Math.sin(phase) * Math.cos(pitch),
        Math.sin(pitch),
      ]
      const lo = ray(i * 2 * delta, theta),
        hi = ray((i + 1) * 2 * delta, theta),
        mid = ray((2 * i + 1) * delta, beta)
      return chart.map((p) => {
        const v = material(i, p)
        const first = p[1] <= w * p[0]
        const major = (i % 2 === 0) === first ? lo : hi
        const ax = material(i, first ? chart[3] : chart[5]),
          ay = material(i, chart[4])
        const l = orient(zero, v, ay) / orient(zero, ax, ay),
          q = orient(zero, ax, v) / orient(zero, ax, ay)
        return tilt(add(mul(major, l * norm(ax)), mul(mid, q * norm(ay))))
      })
    }
    const j = Math.floor((i + 1) / 2) % 4
    const turning = m.action === 'lift'
    const phi = azimuth(i, current)
    const angle = turning
      ? azimuth(i, previous) + (phi - azimuth(i, previous)) * Math.min(1, 2 * t)
      : phi + (Math.round(phi / pi) * pi - phi) * t
    const progress =
      turning && j === current ? Math.max(0, 2 * t - 1) : m.petals.includes(j) ? 1 : 0
    return lifted(progress).map(
      ([x, y, z]): Vec => [x * Math.cos(angle), y, x * Math.sin(angle) + z],
    )
  })
  return (uv: UV) => {
    const { i, a, c, d, l, q } = locate(uv, h)
    const p = points[i]
    return mul(add(p[a], add(mul(sub(p[c], p[a]), l), mul(sub(p[d], p[a]), q))), h)
  }
}
function prepare(e: Engine) {
  const h = e.size / 2
  e.panels = []
  for (let i = 0; i < 8; i++) {
    const ids = chart.map((p) => {
      const v = mul(material(i, p), h)
      const index = e.rest.findIndex((q) => norm(sub(q, v)) < e.eps)
      return index < 0 ? e.rest.push(v) - 1 : index
    })
    for (const tri of triangles) {
      const ring = tri.map((j) => ids[j])
      if (i % 2) ring.reverse()
      e.panels.push({ ring, ranks: [0], moving: new Set() })
    }
  }
}
export function fan(e: Engine, id: string, action: Fan['action'], target?: string) {
  const last = e.motions.at(-1)
  let petals: number[] = []
  if (action === 'gather') {
    if (last) fail('E_SUBSET', 'Gather an open square first.')
    prepare(e)
  } else {
    if (last?.kind !== 'coupled' || last.joint !== 'fan' || last.action === 'close')
      fail('E_SUBSET', 'Open the fan first.')
    petals = last.petals.slice()
    if (action === 'lift') {
      const j = tips.findIndex((name) => target === e.motions[0].id + '.' + name)
      if (j < 0 || petals.includes(j))
        fail('E_REF', 'Select a free edge midpoint of this fan.', '', '/target')
      petals.push(j)
    } else if (petals.length !== 4) fail('E_SUBSET', 'Lift all four petals before closing the fan.')
  }
  const m: Fan = { kind: 'coupled', joint: 'fan', size: e.size, action, petals }
  const solve = fanPose(m, 1)
  const end = e.rest.map((v) => solve([v[0], v[1]]))
  const marks: Segment[] = []
  const part = (ring: number[]) =>
    locate(mul(ring.map((i) => e.rest[i]).reduce(add), 1 / ring.length), e.size / 2)
  for (const { a, b, faces } of incidence(e.panels)) {
    if (faces.length !== 2) continue
    const [p, q] = faces.map((f) => part(f.ring))
    const xy = (i: number): UV => [e.rest[i][0], e.rest[i][1]]
    if (
      action === 'gather' &&
      (p.i !== q.i || p.j + q.j === 4 || (Math.min(p.j, q.j) === 2 && Math.max(p.j, q.j) === 3))
    )
      marks.push({ segmentMm: [xy(a), xy(b)], assignment: p.i === q.i ? 'mountain' : 'valley' })
    if (
      action === 'lift' &&
      Math.floor((p.i + 1) / 2) % 4 === petals.at(-1) &&
      p.i === q.i &&
      (p.j + q.j === 1 || p.j + q.j === 3 || p.j + q.j === 7)
    )
      marks.push({ segmentMm: [xy(a), xy(b)], assignment: p.j + q.j === 1 ? 'valley' : 'mountain' })
  }
  for (const face of e.panels) {
    const { i, j } = part(face.ring)
    const k = (i - 2 * (petals.at(-1) ?? 0) + 9) % 8
    face.ranks.push((k <= 4 ? -k : k - 15) * 10 + [0, 3, 4, 2, 1][j])
  }
  e.poses.push(end)
  e.motions.push({ ...m, id, creases: marks })
}

export function frogSteps(s: Step): Step[] {
  return [
    {
      id: s.id + '.fan',
      op: 'fanBase',
      text: 'Gather eight pleats around the centre, alternating the corners and the edge midpoints.',
    },
    ...tips.map((name) => ({
      id: s.id + '.' + name,
      op: 'petalFold' as const,
      target: s.id + '.fan.' + name,
      text: 'Open the ' + name + ' pair of walls and lift the edge midpoint into a petal.',
    })),
    { id: s.id, op: 'closeFan', title: s.title, text: s.text },
  ]
}
