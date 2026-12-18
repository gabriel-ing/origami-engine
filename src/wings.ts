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
  bends?: { side: number; at: number; degrees: number }[]
}

/** Opposed rotations on two independent flaps. The second hinge at -depth
 * carries the wing root, with equal counter-rotation to hold wing pitch. */
export function deploy(m: Wings, t: number) {
  const pitch = ((m.degrees * Math.PI) / 180) * (m.opening ? 1 : t)
  const phi = m.opening * (m.bends?.length ? 1 : t)
  const span = Math.max(...m.reference.map((p, i) => (m.sides[i] ? p[1] : 0)))
  const pitchBySide = new Map([
    [1, pitch],
    [-1, pitch],
  ])
  // Integrate changes of direction along the original wing. Only the
  // newest outboard section rotates during this operation.
  const turns =
    m.bends?.map(({ side, at, degrees }, i) => {
      const before = pitchBySide.get(side)!
      const after =
        before + ((degrees * Math.PI) / 180 - before) * (i === m.bends!.length - 1 ? t : 1)
      pitchBySide.set(side, after)
      return {
        side,
        root: at * span,
        dy: Math.cos(after) - Math.cos(before),
        dz: Math.sin(after) - Math.sin(before),
      }
    }) ?? []
  return m.reference.map(([x, y, z], i): Vec => {
    const side = m.sides[i]
    if (!side) return [x, y, z]
    const strip = Math.min(y, 0) + m.depth,
      wing = Math.max(0, y)
    const point: Vec = [
      x,
      strip * Math.cos(phi) - m.depth + wing * Math.cos(pitch),
      side * (strip * Math.sin(phi) + wing * Math.sin(pitch)),
    ]
    for (const bend of turns)
      if (bend.side === side && y > bend.root) {
        point[1] += (y - bend.root) * bend.dy
        point[2] += side * (y - bend.root) * bend.dz
      }
    return point
  })
}

/** Flood only across material attachments above the second hinge. */
function bind(e: Engine, depth: number, flatBase: Vec[]) {
  e.split((p) => p[1], flatBase)
  e.split((p) => p[1] + depth, flatBase)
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

export function wings(e: Engine, id: string, flatBase: Vec[], degrees: number, gap?: number) {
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
      sides: bind(e, depth, flatBase),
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

export function validBends(m: Wings) {
  if (m.bends === undefined) return true
  if (!m.opening || !Array.isArray(m.bends) || !m.bends.length || m.bends.length > 12) return false
  const last = new Map<number, { at: number; degrees: number }>()
  for (const bend of m.bends) {
    if (!bend || (bend.side !== 1 && bend.side !== -1)) return false
    const prev = last.get(bend.side)
    if (
      !Number.isFinite(bend.at) ||
      bend.at <= (prev?.at ?? 0) ||
      bend.at >= 1 ||
      !Number.isFinite(bend.degrees) ||
      bend.degrees < 5 ||
      bend.degrees > 175 ||
      bend.degrees === (prev?.degrees ?? m.degrees)
    )
      return false
    last.set(bend.side, bend)
  }
  return true
}

export function bendWing(e: Engine, id: string, side: number, at: number, degrees: number) {
  const last = e.motions.at(-1)
  if (last?.kind !== 'coupled' || last.joint !== 'wings' || !last.opening)
    fail('E_REF', 'Open the body before shaping the wings.')
  const bends = [...(last.bends ?? []), { side, at, degrees }]
  const joint = { ...last, bends }
  if (!validBends(joint))
    fail(
      'E_TARGET',
      'Use a new pitch and work from the root towards the wingtip, with at most twelve bends.',
    )
  const { reference, sides } = joint
  const level = at * e.size * (1 - ratio) * Math.SQRT1_2
  // Only the selected wing is cut. Chart.split refines every prior pose,
  // including the shared flat reference, along the same material edges.
  e.split((p, i) => (sides[i] === side ? p[1] - level : -level), reference)
  while (sides.length < e.rest.length) sides.push(side)
  const creases: Segment[] = []
  const delta =
    degrees - (last.bends?.filter((b) => b.side === side).at(-1)?.degrees ?? last.degrees)
  for (const { a, b, faces } of incidence(e.panels)) {
    if (
      faces.length !== 2 ||
      [a, b].some((i) => sides[i] !== side || Math.abs(reference[i][1] - level) > e.eps)
    )
      continue
    const flap = faces.find((f) => f.ring.some((i) => reference[i][1] > level + e.eps))
    if (!flap) continue
    const [x, y, z] = flap.ring.map((i) => reference[i])
    creases.push({
      segmentMm: [flat(e.rest[a]), flat(e.rest[b])],
      assignment: delta * side * orient(x, y, z) > 0 ? 'valley' : 'mountain',
    })
  }
  if (!creases.length) fail('E_TARGET', 'The requested crease misses the wing.')
  for (const f of e.panels) f.ranks.push(f.ranks.at(-1)!)
  e.poses.push(deploy(joint, 1))
  e.motions.push({ ...joint, id, creases })
}
