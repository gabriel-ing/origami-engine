import { starSteps } from './star.js'
import { miuraSteps } from './miura.js'
import { squash } from './kinematics.js'
import { narrow } from './packet.js'
import { reverse } from './kinematics.js'
import { incidence } from './chart.js'
import type { Panel } from './chart.js'
import { norm, sub, flat } from './math.js'
import { square, petal, ratio } from './kinematics.js'
import type { Engine, Segment } from './engine.js'
import { fail } from './error.js'
import type { Step } from './source.js'
import type { Vec } from './math.js'

const rank = (p: Panel) => p.ranks.at(-1)!
const avg = (p: Panel, pose: Vec[], axis: number) =>
  p.ring.reduce((sum, i) => sum + pose[i][axis], 0) / p.ring.length

/** Bind by material sector. Every later subdivision inherits the sector rank. */
export function collapse(e: Engine, id: string) {
  if (e.now.some((p, i) => norm(sub(p, e.rest[i])) > e.eps))
    fail('E_TARGET', 'Square base requires an open sheet.')
  const pose = e.now.map(square(1))
  for (const f of e.panels) {
    const x = avg(f, e.rest, 0),
      y = avg(f, e.rest, 1)
    f.ranks.push(Math.sign(x + y) * (x * y > 0 ? 3 : 1))
  }
  e.poses.push(pose)
  e.motions.push({ id, kind: 'coupled', joint: 'square', scale: e.size, creases: [] })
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

export function expand(s: Step, back: boolean): Step[] {
  if (s.op === 'pleatedStar') return distribute(s, starSteps(s))
  if (s.op === 'miuraFold') return distribute(s, miuraSteps(s))
  if (s.op === 'narrowPoints') return distribute(s, narrow(s))
  if (s.op !== 'squareBase' && s.op !== 'petalFold') return [s]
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
      direction: diagonal ? 'mountain' : 'valley',
      layers: s.op === 'squareBase' ? 'all' : 'exposed',
    })
    result.push({
      id: id + 'Open',
      op: 'unfold',
      of: id,
      text: 'Open the fold and keep the crease.',
    })
  }
  if (s.op === 'squareBase') {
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

/** Revision one binds an isolated half-sheet pocket. The root is the pair
 * of angle bisectors at the centre. Decline arbitrary packets explicitly. */
export function invert(e: Engine, s: Extract<Step, { crease: string }>) {
  const first = e.motions[0]
  if (
    e.motions.length !== 1 ||
    first.kind !== 'hinge' ||
    first.angleDeg !== 180 ||
    e.rest.some(([x, y], i) => norm(sub(e.now[i], [x, Math.abs(y), 0])) > e.eps)
  )
    fail(
      'E_SUBSET',
      'Reverse requires a single south-to-north valley half fold.',
      'Use the isolated pocket construction.',
    )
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
  const offset = ([x, y]: Vec) => x - y / slope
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
  if (creases.length !== 2) fail('E_TARGET', 'Cannot construct both pocket hinges.')
  for (const f of e.panels) {
    const moving = offset([avg(f, e.now, 0), avg(f, e.now, 1), 0]) > 0
    f.ranks.push((avg(f, e.rest, 1) < 0 ? 1 : -1) * (moving === outside ? 2 : 1))
  }
  e.poses.push(e.rest.map(reverse(1, s.angleDeg, outside)))
  e.motions.push({
    id: s.id,
    kind: 'coupled',
    joint: 'reverse',
    outside,
    degrees: s.angleDeg,
    creases,
  })
}

export function squashPocket(e: Engine, id: string, target: string) {
  const [lower, upper] = e.motions
  if (
    e.motions.length !== 2 ||
    lower.kind !== 'hinge' ||
    upper.kind !== 'hinge' ||
    lower.angleDeg !== 180 ||
    upper.angleDeg !== 180 ||
    e.rest.some(
      ([x, y], i) =>
        norm(sub(e.poses[1][i], [x, Math.abs(y), 0])) > e.eps ||
        norm(sub(e.now[i], [-Math.abs(x), Math.abs(y), 0])) > e.eps,
    )
  )
    fail(
      'E_SUBSET',
      'This squash requires the upper quarter-sheet pocket.',
      'Fold south to north, then east to west.',
    )
  if (target !== upper.id + '.flap')
    fail('E_REF', 'Missing quarter-sheet flap.', 'Use ' + upper.id + '.flap.', '/target')
  e.split(([x, y]) => x + y)
  const creases: Segment[] = []
  for (const { a, b, faces } of incidence(e.panels)) {
    if (
      faces.length === 2 &&
      [a, b].every((i) => Math.abs(e.rest[i][0] - Math.abs(e.rest[i][1])) < e.eps)
    )
      creases.push({ segmentMm: [flat(e.rest[a]), flat(e.rest[b])], assignment: 'valley' })
  }
  for (const f of e.panels) {
    const x = avg(f, e.rest, 0),
      y = avg(f, e.rest, 1)
    f.ranks.push(x < 0 ? rank(f) : (y < 0 ? 2 : 3) + (x > Math.abs(y) ? 1 : 0))
  }
  e.poses.push(e.rest.map(squash(1)))
  e.motions.push({ id, kind: 'coupled', joint: 'squash', scale: e.size, creases })
}
