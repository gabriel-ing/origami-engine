import type { Engine, Segment } from './engine.js'
import { incidence } from './chart.js'
import { add, flat, mul, orient } from './math.js'
import type { Vec, UV } from './math.js'
import type { Step } from './source.js'

export interface Star {
  kind: 'coupled'
  joint: 'star'
  points: number
  degrees: number
}

type StarStep = Extract<Step, { op: 'pleatedStar' }>

export function starSteps(s: StarStep) {
  const result: Step[] = []
  const at = (angle: number, d: number): UV => [
    0.5 + d * Math.cos(angle),
    0.5 + d * Math.sin(angle),
  ]
  // Inscribe an octagon, then a hexadecagon. The surplus stays folded
  // against the back of the ornament throughout the radial collapse.
  for (const n of [4, 8]) {
    const r = 0.5 / Math.cos(Math.PI / n)
    for (let i = 0; i < n; i++) {
      const a = ((2 * i + 1) * Math.PI) / n
      const from = at(a, r).map((v) => Math.min(1, Math.max(0, v))) as UV
      result.push({
        id: s.id + '.rim' + n + '_' + i,
        op: 'fold',
        direction: 'mountain',
        from,
        to: at(a, 1 - r),
        title: 'Shape the rim · ' + (i + 1) + ' of ' + n,
        text:
          (n === 4 ? 'Fold the square corner behind' : 'Tuck the octagon corner behind') +
          ' at ' +
          (360 * (2 * i + 1)) / (2 * n) +
          '° so the new edge is as far from the centre as the original sides. Keep the front smooth.',
      })
    }
  }
  // Bisect existing sectors before their neighbours, to give each guide
  // two physical reference lines on the paper.
  for (let level = 1; level <= s.points; level *= 2) {
    for (let i = level === 1 ? 0 : 1; i < level; i += 2) {
      const a = (i * Math.PI) / level
      const id = s.id + '.ray' + level + '_' + i
      const direction = level === s.points ? 'valley' : 'mountain'
      result.push({
        id,
        op: 'fold',
        direction,
        from: at(a + Math.PI / 2, 0.35),
        to: at(a - Math.PI / 2, 0.35),
        title: 'Crease the ' + (direction === 'mountain' ? 'ridges' : 'valleys'),
        text:
          (level === 1
            ? 'Fold in half along the horizontal diameter. '
            : level === 2
              ? 'Fold in half across the first crease. '
              : 'Bisect the sector through the centre. ') +
          'Make a ' +
          direction +
          ' fold along the ' +
          Number(((180 * i) / level).toFixed(3)) +
          '° line, measured anticlockwise from the right.',
      })
      result.push({
        id: id + 'Open',
        op: 'unfold',
        of: id,
        title: 'Reopen to the rim',
        text: 'Release the diameter. Keep all twelve rim folds tucked behind.',
      })
    }
  }
  return [...result, s]
}

/** Neighbouring spokes have elevations a+b and a-b. Choosing
 * sin(b)=sin(a) tan(delta/2) preserves their dot product cos(delta).
 * The linear map between consecutive rays therefore preserves each facet. */
export function starPose(m: Star, t: number) {
  const delta = Math.PI / m.points
  const a = (t * m.degrees * Math.PI) / 180
  const b = Math.asin(Math.sin(a) * Math.tan(delta / 2))
  const rays = Array.from({ length: m.points * 2 }, (_, i): Vec => {
    const elevation = a + (i % 2 ? b : -b)
    const radius = Math.cos(elevation)
    return [radius * Math.cos(i * delta), radius * Math.sin(i * delta), -Math.sin(elevation)]
  })
  const den = Math.sin(delta)
  return ([x, y]: Vec): Vec => {
    const index = Math.floor(Math.atan2(y, x) / delta)
    const i = (index + rays.length) % rays.length
    const left = (x * Math.sin((index + 1) * delta) - y * Math.cos((index + 1) * delta)) / den
    const right = (y * Math.cos(index * delta) - x * Math.sin(index * delta)) / den
    return add(mul(rays[i], left), mul(rays[(i + 1) % rays.length], right))
  }
}

export function star(e: Engine, s: StarStep) {
  const joint: Star = { kind: 'coupled', joint: 'star', points: s.points, degrees: s.angleDeg }
  const creases: Segment[] = []
  for (const { a, b, faces } of incidence(e.panels)) {
    if (faces.length !== 2) continue
    const [p, q] = [e.now[a], e.now[b]]
    if (Math.abs(p[0] * q[1] - q[0] * p[1]) > e.size * e.eps) continue
    const index = Math.round((Math.atan2(p[1] + q[1], p[0] + q[0]) * s.points) / Math.PI)
    const [u, v, w] = faces[0].ring.map((i) => e.now[i])
    const valley = (index % 2 !== 0) === orient(u, v, w) > 0
    creases.push({
      segmentMm: [flat(e.rest[a]), flat(e.rest[b])],
      assignment: valley ? 'valley' : 'mountain',
    })
  }
  for (const f of e.panels) f.ranks.push(f.ranks.at(-1)!)
  e.poses.push(e.now.map(starPose(joint, 1)))
  e.motions.push({ ...joint, id: s.id, creases })
}
