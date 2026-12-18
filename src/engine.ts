import { resolveHinge } from './hinge.js'
import { Chart, incidence } from './chart.js'
import type { Panel } from './chart.js'
import { add, sub, mul, dot, norm, unit, rotation, orient, overlap, flat } from './math.js'
import type { Vec, UV, Axis } from './math.js'
import { fail } from './error.js'

export type Direction = 'valley' | 'mountain'
export interface Segment {
  segmentMm: [UV, UV]
  assignment: Direction
}
export type Motion = { id: string; creases: Segment[] } & (
  | {
      id: string
      kind: 'hinge' | 'rigid'
      axisMm: Axis
      angleDeg: number
    }
  | {
      kind: 'coupled'
      joint: import('./kinematics.js').Joint
      scale: number
      frame?: import('./pocket.js').Frame
    }
  | import('./pocket.js').Sink
  | import('./fan.js').Fan
  | import('./radial.js').Vertex
  | import('./spine.js').Spine
  | import('./star.js').Star
  | import('./miura.js').Miura
  | import('./wings.js').Wings
  | import('./kinematics.js').Pleat
  | {
      kind: 'coupled'
      joint: 'reverse'
      frame?: import('./pocket.js').Frame
      outside: boolean
      degrees: number
    }
)
const rank = (p: Panel) => p.ranks.at(-1)!

/** Follow off-axis material attachments, never spatial coincidence. */
function accessible(
  sheet: Chart,
  candidates: Panel[],
  source: Vec,
  onAxis: (i: number) => boolean,
  sign: number,
) {
  const incident = new Map<number, Panel[]>()
  for (const f of candidates)
    for (const i of f.ring)
      if (!onAxis(i)) {
        if (!incident.has(i)) incident.set(i, [])
        incident.get(i)!.push(f)
      }
  const seeds = candidates.filter((f) => sheet.contains(f, source))
  if (!seeds.length) fail('E_REF', 'No flap contains this source.')
  const packet = new Set([seeds[0]])
  for (const f of packet)
    for (const i of f.ring) for (const other of incident.get(i) ?? []) packet.add(other)
  if (seeds.some((f) => !packet.has(f)))
    fail('E_AMBIGUOUS', 'Several flaps meet here.', 'Use a point inside a single flap.')
  const polygon = (f: Panel) => f.ring.map((i) => sheet.now[i])
  for (const f of packet)
    for (const other of candidates) {
      if (
        !packet.has(other) &&
        sign * (rank(other) - rank(f)) >= 0 &&
        overlap(polygon(f), polygon(other), sheet.eps)
      )
        fail(
          'E_TRAPPED',
          'Another layer covers the selected material.',
          'Choose an exposed source or fold all layers.',
        )
    }
  return packet
}

/** Mutable, single-build planner. Discard on failure. Coordinates are centred mm. */
export class Engine extends Chart {
  readonly motions: Motion[] = []
  private stack: number[] = []
  private reopened = new Map<string, number>()
  get hasActiveHinge() {
    const index = this.stack.at(-1)
    const m = index === undefined ? undefined : this.motions[index]
    return m?.kind === 'hinge' && Math.abs(m.angleDeg) < 180
  }
  targetErrors = new Map<string, number>()
  fold(
    id: string,
    from: Vec,
    to: Vec,
    direction: Direction = 'valley',
    layers: 'all' | 'exposed' | 'previous' = 'all',
  ) {
    if (this.hasActiveHinge) fail('E_SUBSET', 'Undo partial hinges before folding flat.')
    const p = this.locate(from),
      q = this.locate(to),
      delta = sub(p, q)
    if (norm(delta) <= this.eps)
      fail(
        'E_COINCIDENT',
        'The two points already meet.',
        'Choose distinct current positions.',
        '/to',
      )
    const n = unit(delta),
      mid = mul(add(p, q), 0.5),
      d: Vec = [n[1], -n[0], 0]
    const side = (v: Vec) => dot(sub(v, mid), n)
    this.split(side)
    const onAxis = (i: number) => Math.abs(side(this.now[i])) <= this.eps
    const candidates = this.panels.filter((f) => f.ring.some((i) => side(this.now[i]) > this.eps))
    const s = direction === 'valley' ? 1 : -1
    const packet =
      layers === 'exposed' ? accessible(this, candidates, from, onAxis, s) : new Set(candidates)
    if (layers === 'previous') {
      const previous = this.motions.length - 1
      const m = this.motions[previous]
      if (m?.kind !== 'hinge' || this.stack.at(-1) !== previous)
        fail('E_REF', 'A return pleat needs a preceding fold.', '', '/layers')
      for (const f of packet) if (!f.moving.has(previous)) packet.delete(f)
      if (![...packet].some((f) => this.contains(f, from)))
        fail('E_REF', 'Choose material moved by the preceding fold.', '', '/from')
    }
    const creases: Segment[] = []
    for (const { a, b, faces } of incidence(this.panels)) {
      if (faces.length !== 2 || packet.has(faces[0]) === packet.has(faces[1])) continue
      if (!onAxis(a) || !onAxis(b)) fail('E_SEAM', 'Selection would tear an attached edge.')
      const [x, y, z] = faces.find((f) => packet.has(f))!.ring.map((i) => this.now[i])
      creases.push({
        segmentMm: [flat(this.rest[a]), flat(this.rest[b])],
        assignment: s * orient(x, y, z) > 0 ? 'valley' : 'mountain',
      })
    }
    if (!creases.length) fail('E_SEAM', 'No material hinge connects this flap.')
    const order = [...new Set([...packet].map(rank))].sort((a, b) => b - a)
    const boundary = Math.max(...this.panels.map((f) => s * rank(f)))
    const next = (f: Panel) =>
      packet.has(f) ? s * boundary + order.indexOf(rank(f)) + (s > 0 ? 1 : -order.length) : rank(f)
    const axisMm: Axis = [mid, add(mid, mul(d, this.size))]
    this.stack.push(this.motions.length)
    this.apply({ id, kind: 'hinge', axisMm, angleDeg: s * 180, creases }, packet, next)
    const error = norm(sub(this.locate(from), q))
    if (error > this.size * 1e-5) fail('E_TARGET', 'Point missed its captured target.')
    this.targetErrors.set(id, error)
  }
  hinge(id: string, target: string, crease: string, direction: Direction, angleDeg: number) {
    const guide = this.reopened.get(target)
    if (guide === undefined)
      fail('E_REF', 'Unknown or unopened flap.', 'Fold and unfold the flap first.', '/target')
    if (crease !== this.motions[guide].id + '.crease')
      fail('E_REF', 'The crease and flap must come from the same fold.', '', '/crease')
    const delta = direction === 'valley' ? angleDeg : -angleDeg
    if (!(angleDeg > 0 && angleDeg < 180))
      fail('E_TARGET', 'Expected a partial turn.', '', '/angleDeg')
    const { axisMm, packet } = resolveHinge(this, guide, delta)
    this.stack.push(this.motions.length)
    this.apply({ id, kind: 'hinge', axisMm, angleDeg: delta, creases: [] }, packet, rank)
  }
  // Kite flaps have disjoint interiors. Release just the original
  // moving material without restoring the other half's pose or ranks.
  releaseKite(id: string, index: number) {
    const m = this.motions[index]
    if (m?.kind !== 'hinge') fail('E_REF', 'Missing kite flap.')
    this.stack = []
    const packet = new Set(this.panels.filter((f) => f.moving.has(index)))
    this.apply({ ...m, id, angleDeg: -m.angleDeg, creases: [] }, packet, (f) =>
      packet.has(f) ? f.ranks[index] : rank(f),
    )
  }
  unfold(id: string, of: string) {
    const index = this.stack.at(-1)
    if (
      index === undefined ||
      this.motions[index].id !== of ||
      this.motions.slice(index).some((m) => m.kind === 'coupled')
    )
      fail(
        'E_UNDO',
        'Cannot unfold ' + of + '.',
        'Name the latest active fold since the last turn.',
        '/of',
      )
    if (!this.hasActiveHinge) this.reopened.set(of + '.flap', index)
    this.stack.pop()
    const m = this.motions[index]
    if (m.kind !== 'hinge') fail('E_UNDO', 'Not a hinge.')
    this.apply(
      { ...m, id, angleDeg: -m.angleDeg, creases: [] },
      new Set(this.panels.filter((f) => f.moving.has(index))),
      (f) => f.ranks[index],
      this.poses[index],
    )
  }
  turnOver(id: string, axis: 'x' | 'y') {
    if (this.hasActiveHinge) fail('E_SUBSET', 'Undo partial hinges before turning over.')
    const center = (v: number[]) => 0.5 * (Math.min(...v) + Math.max(...v))
    const a: Vec = [center(this.now.map((v) => v[0])), center(this.now.map((v) => v[1])), 0]
    const b = add(a, axis === 'x' ? [this.size, 0, 0] : [0, this.size, 0])
    this.apply(
      { id, kind: 'rigid', axisMm: [a, b], angleDeg: 180, creases: [] },
      new Set(this.panels),
      (f) => -rank(f),
    )
    this.stack = []
  }
  private apply(
    m: Exclude<Motion, { kind: 'coupled' }>,
    packet: Set<Panel>,
    next: (f: Panel) => number,
    restore?: Vec[],
  ) {
    const rotate = rotation(m.axisMm, m.angleDeg)
    const moving = new Set<number>(),
      fixed = new Set<number>()
    for (const f of this.panels) {
      for (const i of f.ring) (packet.has(f) ? moving : fixed).add(i)
      if (packet.has(f)) f.moving.add(this.motions.length)
      f.ranks.push(next(f))
    }
    const end = this.now.map((p, i) => {
      const v = moving.has(i) ? rotate(p) : p
      if (
        (fixed.has(i) && norm(sub(p, v)) > this.eps * 4) ||
        (restore && norm(sub(restore[i], v)) > this.size * 1e-6)
      )
        fail('E_SEAM', 'A shared vertex leaves its attachment.')
      return restore?.[i] ?? (fixed.has(i) ? p : v)
    })
    this.motions.push(m)
    this.poses.push(end)
  }
}
