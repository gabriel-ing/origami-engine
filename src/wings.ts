import { incidence } from './chart.js'
import type { Engine, Segment } from './engine.js'
import { fail } from './error.js'
import type { Vec } from './math.js'
import { norm, sub, orient, flat } from './math.js'
import { ratio } from './kinematics.js'

export interface Wings {
  kind: 'coupled'
  joint: 'wings'
  reference: Vec[]
  sides: number[]
  depth: number
  degrees: number
  opening: number
}

/** Opposed rotations on two independent flaps. The second hinge at -depth
 * carries the wing root, with equal counter-rotation to hold wing pitch. */
export function deploy(m: Wings, t: number) {
  const pitch = ((m.degrees * Math.PI) / 180) * (m.opening ? 1 : t)
  const phi = m.opening * t
  return m.reference.map(([x, y, z], i): Vec => {
    const side = m.sides[i]
    if (!side) return [x, y, z]
    const strip = Math.min(y, 0) + m.depth,
      wing = Math.max(0, y)
    return [
      x,
      strip * Math.cos(phi) - m.depth + wing * Math.cos(pitch),
      side * (strip * Math.sin(phi) + wing * Math.sin(pitch)),
    ]
  })
}

/** Flood only across material attachments above the second hinge. */
function bind(e: Engine, depth: number) {
  e.split((p) => p[1])
  e.split((p) => p[1] + depth)
  const sides = e.rest.map(() => 0)
  for (const sign of [1, -1]) {
    const tip = e.rest.findIndex(([x, y]) => sign * x === e.size / 2 && sign * y === e.size / 2)
    const connected = new Set([tip])
    for (const i of connected)
      for (const f of e.panels)
        if (f.ring.includes(i))
          for (const j of f.ring) if (e.now[j][1] > -depth + e.eps) connected.add(j)
    for (const i of connected) {
      if (sides[i] || Math.sign(e.rest[i][0] + e.rest[i][1]) !== sign)
        fail('E_SEAM', 'Wing root crosses a supporting attachment.')
      sides[i] = sign
    }
  }
  return sides
}

export function wings(e: Engine, id: string, degrees: number, gap?: number) {
  const last = e.motions.at(-1)
  const depth = (ratio * e.size) / Math.sqrt(32)
  let joint: Wings
  if (gap !== undefined) {
    if (last?.kind !== 'coupled' || last.joint !== 'wings' || last.opening)
      fail('E_REF', 'Spread the wings before opening the body.')
    if (gap >= 2 * depth * Math.sin((last.degrees * Math.PI) / 180))
      fail(
        'E_TARGET',
        'Gap exceeds the available wing-root travel.',
        'Reduce gapMm or increase the wing angle.',
        '/gapMm',
      )
    joint = { ...last, opening: Math.asin(gap / (2 * depth)) }
  } else {
    if (degrees > 90)
      fail(
        'E_TARGET',
        'Wing rotation beyond 90 degrees needs additional contact constraints.',
        'Use at most 90 degrees.',
      )
    joint = {
      kind: 'coupled',
      joint: 'wings',
      degrees,
      depth,
      sides: bind(e, depth),
      reference: e.now,
      opening: 0,
    }
  }
  const creases: Segment[] = []
  const level = gap === undefined ? 0 : -depth
  for (const { a, b, faces } of incidence(e.panels)) {
    if (faces.length !== 2 || [a, b].some((i) => Math.abs(joint.reference[i][1] - level) > e.eps))
      continue
    const moving = faces.find((f) =>
      f.ring.some((i) => joint.sides[i] && joint.reference[i][1] > level + e.eps),
    )
    if (!moving) continue
    const [x, y, z] = moving.ring.map((i) => joint.reference[i])
    const sign = moving.ring.map((i) => joint.sides[i]).find(Boolean)!
    creases.push({
      segmentMm: [flat(e.rest[a]), flat(e.rest[b])],
      assignment: sign * orient(x, y, z) > 0 ? 'valley' : 'mountain',
    })
  }
  const end = deploy(joint, 1)
  for (const f of e.panels) f.ranks.push(f.ranks.at(-1)!)
  e.poses.push(end)
  e.motions.push({ ...joint, id, creases })
  if (gap !== undefined) {
    const d = (ratio * e.size) / 2
    const distance = norm(sub(e.locate([d, d, 0]), e.locate([-d, -d, 0])))
    if (Math.abs(distance - gap) > e.size * 1e-6)
      fail('E_TARGET', 'Wing roots missed the required separation.')
    e.targetErrors.set(id, Math.abs(distance - gap))
  }
}
