import { frogSteps } from './fan.js'
import { starSteps } from './star.js'
import { miuraSteps } from './miura.js'
import { squash } from './kinematics.js'
import { narrow } from './packet.js'
import { reverse } from './kinematics.js'
import { incidence } from './chart.js'
import type { Panel } from './chart.js'
import { halfFrame, local, inFrame, reach, sinkPose } from './pocket.js'
import { dot, mul, norm, sub, flat } from './math.js'
import { square, petal, ratio } from './kinematics.js'
import type { Engine, Segment } from './engine.js'
import { fail } from './error.js'
import type { Step } from './source.js'
import type { Vec } from './math.js'

const rank = (p: Panel) => p.ranks.at(-1)!
const avg = (p: Panel, pose: Vec[], axis: number) =>
  p.ring.reduce((sum, i) => sum + pose[i][axis], 0) / p.ring.length

/** Bind by material sector. Every later subdivision inherits the sector rank. */
export function collapse(e: Engine, id: string, waterbomb = false) {
  if (e.now.some((p, i) => norm(sub(p, e.rest[i])) > e.eps))
    fail('E_TARGET', 'Square base requires an open sheet.')
  if (waterbomb) e.split((p) => p[0])
  const pose = e.now.map(square(1, waterbomb))
  for (const f of e.panels) {
    const x = avg(f, e.rest, 0),
      y = avg(f, e.rest, 1)
    f.ranks.push(
      waterbomb
        ? Math.sign(y) * (Math.abs(y) > Math.abs(x) ? 3 : 1)
        : Math.sign(x + y) * (x * y > 0 ? 3 : 1),
    )
  }
  e.poses.push(pose)
  e.motions.push({
    id,
    kind: 'coupled',
    joint: waterbomb ? 'waterbomb' : 'square',
    scale: e.size,
    creases: [],
  })
}

export function lift(e: Engine, id: string) {
  const a = e.size / Math.sqrt(8),
    r = ratio * a
  e.split((p) => p[1] + r)
  const solve = petal(1, a)
  const end: Vec[] = [],
    creases: Segment[] = []
  for (const { a, b, faces } of incidence(e.panels)) {
    if (
      faces.length === 2 &&
      faces.every((f) => rank(f) === 3) &&
      [a, b].every((i) => Math.abs(e.now[i][1] + r) < e.eps)
    )
      creases.push({ segmentMm: [flat(e.rest[a]), flat(e.rest[b])], assignment: 'mountain' })
  }
  for (const face of e.panels) {
    const layer = rank(face)
    for (const i of face.ring) {
      const p = solve(e.now[i], layer)
      if (end[i] && norm(sub(end[i], p)) > e.eps) fail('E_SEAM', 'Petal wall missed its guide.')
      end[i] = p
    }
    const x = Math.abs(avg(face, e.now, 0)),
      y = avg(face, e.now, 1)
    const wall = x > (r * (y + 2 * a)) / (2 * a - r)
    const next = layer === 3 ? (wall ? 5 : y < -r ? 4 : 3) : layer === 1 && wall ? 2 : layer
    face.ranks.push(next)
  }
  e.poses.push(end)
  e.motions.push({ id, kind: 'coupled', joint: 'petal', scale: a, creases })
}

export function expand(s: Step, back: boolean, kiteFlap?: string): Step[] {
  if (s.op === 'rabbitEar' && kiteFlap)
    return distribute(s, [
      {
        op: 'unfold',
        id: s.id + '.open',
        of: kiteFlap,
        text: 'Lift this folded edge back out, holding the opposite flap in place.',
      },
      { ...s },
    ])
  if (s.op === 'pleatedStar') return distribute(s, starSteps(s))
  if (s.op === 'miuraFold') return distribute(s, miuraSteps(s))
  if (s.op === 'narrowPoints') return distribute(s, narrow(s))
  if (s.op === 'swivelFold')
    return distribute(s, [
      {
        id: s.id + '.open',
        op: 'unfold',
        of: s.target.split('.')[0],
        text: 'Release the half fold and keep its spine as the pivot.',
      },
      { ...s },
    ])
  if (s.op === 'frogBase') return distribute(s, frogSteps(s))
  if (s.op === 'fishBase')
    return distribute(s, [
      {
        id: s.id + '.first',
        op: 'rabbitEar',
        tip: 'sw',
        text: 'Pinch the southwest corner along the three angle bisectors and flatten the ear.',
      },
      { id: s.id, op: 'rabbitEar', tip: 'ne', text: s.text, title: s.title },
    ])
  if (s.op === 'kiteBase') {
    const r = Math.SQRT1_2
    return distribute(s, [
      {
        id: s.id + '.first',
        op: 'fold',
        from: 'nw',
        to: [r, r],
        text: 'Bring the left edge to the rising diagonal.',
      },
      { id: s.id, op: 'fold', from: 'se', to: [r, r], text: s.text, title: s.title },
    ])
  }
  if (s.op !== 'squareBase' && s.op !== 'waterbombBase' && s.op !== 'petalFold') return [s]
  const result: Step[] = []
  function guide(
    label: string,
    from: string,
    to: string | [number, number],
    text: string,
    diagonal = false,
  ) {
    const id = s.id + '.' + label
    result.push({
      id,
      op: 'fold',
      from,
      to,
      text,
      direction: diagonal !== (s.op === 'waterbombBase') ? 'mountain' : 'valley',
      layers: s.op === 'petalFold' ? 'exposed' : 'all',
    })
    result.push({
      id: id + 'Open',
      op: 'unfold',
      of: id,
      text: 'Open the fold and keep the crease.',
    })
  }
  if (s.op === 'waterbombBase') {
    guide('horizontal', 'south', 'north', 'Mountain fold the bottom edge behind the top.')
    guide('firstDiagonal', 'nw', 'se', 'Bring opposite corners together.', true)
    guide('secondDiagonal', 'ne', 'sw', 'Fold the other diagonal.', true)
  } else if (s.op === 'squareBase') {
    guide('vertical', 'east', 'west', 'Fold the right edge to the left edge.')
    guide('horizontal', 'north', 'south', 'Fold the top edge to the bottom edge.')
    guide('firstDiagonal', 'nw', 'se', 'Mountain fold along the first diagonal.', true)
    guide('secondDiagonal', 'ne', 'sw', 'Mountain fold along the other diagonal.', true)
  } else {
    const uv = 0.5 + ((back ? -1 : 1) * ratio) / 4
    guide(
      'left',
      back ? 'south' : 'north',
      [uv, uv],
      'Bring the left edge of the top flap to the centre.',
    )
    guide(
      'right',
      back ? 'west' : 'east',
      [uv, uv],
      'Bring the right edge of the top flap to the centre.',
    )
  }
  result.push({ ...s })
  return distribute(s, result)
}
function distribute(s: Step, result: Step[]) {
  if (s.durationMs !== undefined) {
    const ms = Math.floor(s.durationMs / result.length)
    if (ms < 1400)
      fail(
        'E_SCHEMA',
        'Recipe duration is too short.',
        'Allow at least ' + 1400 * result.length + ' ms or omit durationMs.',
        '/durationMs',
      )
    result.forEach(
      (step, i) => (step.durationMs = ms + (i < s.durationMs! % result.length ? 1 : 0)),
    )
  }
  return result
}

export function invert(
  e: Engine,
  s: Extract<Step, { op: 'insideReverseFold' | 'outsideReverseFold' }>,
  tip?: Vec,
) {
  const first = e.motions.at(-1)
  const frame = halfFrame(first, e.eps)
  if (
    !first ||
    e.rest.some((p, i) => {
      const [x, y] = local(frame, p)
      const [u, v, z] = local(frame, e.now[i])
      return Math.hypot(x - u, Math.abs(y) - v, z) > e.eps
    })
  )
    fail('E_SUBSET', 'The selected fold must form a two-wall pocket on an open sheet.')
  const length = reach(frame, e.size)
  if (tip) {
    const [x, y] = local(frame, tip)
    if (Math.abs(y) > e.eps || Math.abs(Math.abs(x) - length) > e.eps)
      fail('E_REF', 'Choose an endpoint of the pocket spine.', '', '/tip')
    if (x < 0) frame.x = mul(frame.x, -1)
  }
  frame.origin = mul(frame.x, length * (s.at ?? 0))
  if (s.target !== first.id + '.packet' || s.crease !== first.id + '.root')
    fail(
      'E_REF',
      'Expected ' + first.id + '.packet and ' + first.id + '.root.',
      'Bind the two walls and the centre root of the same fold.',
      '/target',
    )
  if (s.angleDeg >= 180 || s.angleDeg < 1e-4)
    fail(
      'E_TARGET',
      'The root sector is degenerate.',
      'Use an angle between 0.0001 and 180 degrees, excluding 180.',
      '/angleDeg',
    )
  const outside = s.op === 'outsideReverseFold'
  const slope = (outside ? -1 : 1) * Math.tan((s.angleDeg * Math.PI) / 360)
  const offset = (p: Vec) => {
    const [x, y] = local(frame, p)
    return x - y / slope
  }
  e.split(offset)
  const creases: Segment[] = []
  for (const { a, b, faces } of incidence(e.panels)) {
    if (
      faces.length !== 2 ||
      Math.abs(offset(e.now[a])) > e.eps ||
      Math.abs(offset(e.now[b])) > e.eps
    )
      continue
    creases.push({
      segmentMm: [flat(e.rest[a]), flat(e.rest[b])],
      assignment: outside ? 'mountain' : 'valley',
    })
  }
  if (creases.length < 2) fail('E_TARGET', 'Cannot construct both pocket hinges.')
  for (const f of e.panels) {
    const moving = offset([avg(f, e.now, 0), avg(f, e.now, 1), 0]) > 0
    f.ranks.push(
      (dot(frame.y, [avg(f, e.rest, 0), avg(f, e.rest, 1), 0]) < 0 ? 1 : -1) *
        (moving === outside ? 2 : 1),
    )
  }
  e.poses.push(e.rest.map(inFrame(frame, reverse(1, s.angleDeg, outside))))
  e.motions.push({
    id: s.id,
    kind: 'coupled',
    joint: 'reverse',
    frame,
    outside,
    degrees: s.angleDeg,
    creases,
  })
}

function quarter(e: Engine, target: string) {
  const [lower, upper] = e.motions.slice(-2)
  const frame = halfFrame(lower, e.eps)
  const second = halfFrame(upper, e.eps)
  const sign = dot(frame.x, second.y)
  if (Math.abs(sign) < 1 - 1e-10) fail('E_SUBSET', 'The two pocket creases must be perpendicular.')
  if (sign > 0) frame.x = mul(frame.x, -1)
  const original = e.rest.map((p) => local(frame, p))
  const before = e.poses.at(-2)!
  if (
    original.some(
      ([x, y], i) =>
        norm(sub(local(frame, before[i]), [x, Math.abs(y), 0])) > e.eps ||
        norm(sub(local(frame, e.now[i]), [-Math.abs(x), Math.abs(y), 0])) > e.eps,
    )
  )
    fail('E_SUBSET', 'This move requires a quarter-sheet pocket.')
  if (target !== upper.id + '.flap')
    fail('E_REF', 'Missing quarter-sheet flap.', 'Use ' + upper.id + '.flap.', '/target')
  return frame
}
export function squashPocket(e: Engine, id: string, target: string) {
  const frame = quarter(e, target)
  e.split((p) => {
    const [x, y] = local(frame, p)
    return x + y
  })
  const chart = e.rest.map((p) => local(frame, p))
  const creases: Segment[] = []
  for (const { a, b, faces } of incidence(e.panels)) {
    if (
      faces.length === 2 &&
      [a, b].every((i) => Math.abs(chart[i][0] - Math.abs(chart[i][1])) < e.eps)
    )
      creases.push({ segmentMm: [flat(e.rest[a]), flat(e.rest[b])], assignment: 'valley' })
  }
  for (const f of e.panels) {
    const x = avg(f, chart, 0),
      y = avg(f, chart, 1)
    f.ranks.push(x < 0 ? rank(f) : (y < 0 ? 2 : 3) + (x > Math.abs(y) ? 1 : 0))
  }
  e.poses.push(e.rest.map(inFrame(frame, squash(1))))
  e.motions.push({ id, kind: 'coupled', joint: 'squash', frame, scale: e.size, creases })
}

export function sink(e: Engine, id: string, target: string, at: number) {
  const frame = quarter(e, target)
  // The last valley split places the second pair above the first. Use
  // its normal as the signed local wall coordinate.
  const depth = (at * e.size) / 2
  const joint = {
    kind: 'coupled' as const,
    joint: 'sink' as const,
    frame: { x: frame.y, y: mul(frame.x, -1), origin: frame.origin },
    depth,
  }
  const cut = (p: Vec) => {
    const [x, y] = local(joint.frame, p)
    return x + y - depth
  }
  e.split(cut)
  const creases: Segment[] = []
  for (const { a, b, faces } of incidence(e.panels)) {
    if (
      faces.length === 2 &&
      Math.abs(cut(e.now[a])) <= e.eps &&
      Math.abs(cut(e.now[b])) <= e.eps
    ) {
      const f = faces[0]
      creases.push({
        segmentMm: [flat(e.rest[a]), flat(e.rest[b])],
        assignment:
          dot(frame.x, [avg(f, e.rest, 0), avg(f, e.rest, 1), 0]) *
            dot(frame.y, [avg(f, e.rest, 0), avg(f, e.rest, 1), 0]) >
          0
            ? 'valley'
            : 'mountain',
      })
    }
  }
  if (creases.length < 4) fail('E_SEAM', 'The sink needs a closed ring around the point.')
  for (const f of e.panels) {
    const old = rank(f)
    const moving = f.ring.some((i) => cut(e.now[i]) < -e.eps)
    f.ranks.push(moving ? (old < 2 ? 1 - old : 5 - old) : old < 2 ? old - 4 : old + 4)
  }
  e.poses.push(e.rest.map(sinkPose(joint, 1)))
  e.motions.push({ ...joint, id, creases })
}
