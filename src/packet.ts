import { incidence } from './chart.js'
import type { Panel } from './chart.js'
import { flat, orient } from './math.js'
import { fail } from './error.js'
import type { Engine, Segment } from './engine.js'
import { pleat, ratio } from './kinematics.js'
import type { Bend, Pleat } from './kinematics.js'
import type { Step } from './source.js'
import type { Vec, UV } from './math.js'

export function narrow(s: Step) {
  const w = 1 - Math.hypot(ratio, 2 - ratio) / 2
  const result: Step[] = []
  for (const b of [1, -1]) {
    for (const sign of [-1, 1]) {
      const name = sign < 0 ? 'left' : 'right'
      const from: UV = [0.5, 0.5]
      from[sign < 0 ? 1 : 0] += (b * ratio) / 2
      result.push({
        id: s.id + (b > 0 ? '.front' : '.back') + name,
        op: 'fold',
        from,
        to: [0.5 + (w * sign * b) / 2, 0.5 - (w * sign * b) / 2],
        layers: 'exposed',
        text: 'Fold the ' + name + ' lower edge to the centre.',
      })
    }
    result.push({
      id: s.id + (b > 0 ? '.turn' : '.return'),
      op: 'turnOver',
      axis: 'y',
      text: 'Turn the model over.',
    })
  }
  return result
}

interface Packet {
  side: number
  root: string
  bends: Bend[]
}
export class Packets {
  readonly active = new Map<string, Packet>()
  readonly reference: Vec[]
  constructor(
    readonly id: string,
    e: Engine,
  ) {
    this.reference = e.now
    for (const [name, side] of [
      ['left', -1],
      ['right', 1],
    ] as const)
      this.active.set(id + '.' + name, { side, root: id + '.' + name + 'Root', bends: [] })
  }
  invert(e: Engine, s: Extract<Step, { crease: string }>) {
    const packet = this.active.get(s.target)
    if (!packet || packet.root !== s.crease)
      fail(
        'E_REF',
        'Incompatible packet and root: ' + s.target + ' / ' + s.crease,
        'Choose a matching unused packet and root.',
        '/crease',
      )
    if (s.op !== 'insideReverseFold' || s.angleDeg >= 180 || s.angleDeg < 1)
      fail('E_TARGET', 'Unsupported packet direction or degenerate angle.')
    const { side } = packet
    const at = s.at ?? (packet.bends.length ? 0.825 : 0.35)
    if (at < 0.35)
      fail('E_TARGET', 'The reverse would enter the supporting body.', 'Use at least 0.35.', '/at')
    const root = (at * e.size) / Math.SQRT2
    const previous = packet.bends.at(-1)
    if (previous && root <= previous.root + e.eps)
      fail(
        'E_TARGET',
        'The next reverse must be farther along the original spine.',
        'Increase at.',
        '/at',
      )
    const slope = Math.tan((s.angleDeg * Math.PI) / 360)
    const cut = ([x, y]: Vec) => -y - root - (side * x) / slope
    // The opposite point is a different material packet. Extending the
    // crease through it creates unnecessary cuts in every earlier pose.
    e.split(
      (p, i) => (side * (e.rest[i][0] - e.rest[i][1]) < -e.eps ? -root : cut(p)),
      this.reference,
    )
    const bends = [...packet.bends, { root, degrees: s.angleDeg }]
    const joint: Pleat = { kind: 'coupled', joint: 'pleat', side, bends, reference: this.reference }
    const solve = pleat(1, joint)
    const end = e.now.map((p, i) => solve(flat(e.rest[i]), p, i))
    const moving = (f: Panel) =>
      f.ring.some((i) => side * (e.rest[i][0] - e.rest[i][1]) > e.eps) &&
      f.ring.some((i) => cut(this.reference[i]) > e.eps)
    const creases: Segment[] = []
    for (const { a, b, faces } of incidence(e.panels)) {
      if (faces.length !== 2 || moving(faces[0]) === moving(faces[1])) continue
      const face = faces.find(moving)!
      const [x, y, z] = face.ring.map((i) => e.now[i])
      creases.push({
        segmentMm: [flat(e.rest[a]), flat(e.rest[b])],
        assignment: orient(x, y, z) * face.ranks.at(-1)! < 0 ? 'valley' : 'mountain',
      })
    }
    const max = Math.max(...e.panels.map((f) => Math.abs(f.ranks.at(-1)!)))
    for (const f of e.panels) {
      const old = f.ranks.at(-1)!
      f.ranks.push(Math.sign(old) * (moving(f) ? max + 1 - Math.abs(old) : max + Math.abs(old)))
    }
    e.poses.push(end)
    e.motions.push({ ...joint, id: s.id, creases })
    this.active.delete(s.target)
    if (bends.length < 4) this.active.set(s.id + '.tip', { side, bends, root: s.id + '.headLine' })
  }
}
