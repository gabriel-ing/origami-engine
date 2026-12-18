import { incidence } from './chart.js'
import type { Engine, Segment } from './engine.js'
import { fail } from './error.js'
import { flat, mul, orient, sub, norm } from './math.js'
import type { Vec } from './math.js'
import { halfFrame, local, world } from './pocket.js'
import type { Frame } from './pocket.js'
import type { Step } from './source.js'

export interface Spine {
  kind: 'coupled'
  joint: 'spine'
  frame: Frame
  reference: Vec[]
  bends: { root: number; degrees: number }[]
}

const slope = (degrees: number) => Math.tan((degrees * Math.PI) / 360)
export function spinePose(m: Spine, t: number) {
  const h = Math.PI * Math.min(t, 1 - t),
    c = t === 0.5 ? 0 : Math.cos(h),
    s = Math.sin(h)
  // Open both walls to the branch change. Existing reversals straighten
  // during opening and re-form along with the new one on closing.
  let theta = 0
  const cuts = m.bends.map(({ root, degrees }, i) => {
    const old = theta,
      k = slope(degrees)
    if (i < m.bends.length - 1 || t > 0.5) theta += (i % 2 ? -1 : 1) * 2 * Math.atan(k * c)
    return { root, k, dx: Math.cos(theta) - Math.cos(old), dy: Math.sin(theta) - Math.sin(old) }
  })
  return (p: Vec) => {
    const [x, y] = local(m.frame, p)
    let u = x,
      v = Math.abs(y) * c
    for (const { root, k, dx, dy } of cuts) {
      const d = Math.max(0, x - root - Math.abs(y) / k)
      u += dx * d
      v += dy * d
    }
    return world(m.frame, [u, v, -y * s])
  }
}

export function reverseSpine(
  e: Engine,
  step: Extract<Step, { op: 'insideReverseFold' | 'outsideReverseFold' }>,
  tip: Vec,
) {
  const prev = e.motions.at(-1)
  const last = prev?.kind === 'coupled' && prev.joint === 'spine' ? prev : undefined
  const frame = last?.frame ?? halfFrame(prev, e.eps)
  const reference = last?.reference ?? e.poses.at(-2)!
  if (
    !prev ||
    step.target !== prev.id + (last ? '.tip' : '.packet') ||
    step.crease !== prev.id + (last ? '.headLine' : '.root')
  )
    fail('E_REF', 'Select the matching packet and root of the preceding fold.')
  if (!last && local(frame, e.locate(tip, reference))[0] < 0) frame.x = mul(frame.x, -1)
  const [length, width] = local(frame, e.locate(tip, reference))
  if (
    length <= e.eps ||
    Math.abs(width) > e.eps ||
    reference.some((p) => local(frame, p)[0] > length + e.eps)
  )
    fail('E_REF', 'Select the outer end of the folded spine.', '', '/tip')
  if (step.at === undefined) fail('E_REF', 'Choose a station on the spine.', '', '/at')
  const root = length * step.at,
    bends = last?.bends ?? []
  if (
    root <= (bends.at(-1)?.root ?? 0) + e.eps ||
    bends.length >= 6 ||
    step.angleDeg < 1 ||
    step.angleDeg >= 180
  )
    fail(
      'E_TARGET',
      'Use increasing stations and angles from 1 to below 180 degrees for up to six bends.',
    )
  const outside = step.op === 'outsideReverseFold'
  const degrees = (outside ? -1 : 1) * step.angleDeg
  const cut = (p: Vec) => {
    const [x, y] = local(frame, p)
    return x - root - Math.abs(y) / slope(degrees)
  }
  if (
    bends.some((b) =>
      reference.some((p) => {
        const [x, y] = local(frame, p)
        return cut(p) > e.eps && x - b.root - Math.abs(y) / slope(b.degrees) < -e.eps
      }),
    )
  )
    fail('E_TARGET', 'The new reverse crosses an earlier root.')
  e.split(cut, reference)
  const joint: Spine = {
    kind: 'coupled',
    joint: 'spine',
    frame,
    reference,
    bends: [...bends, { root, degrees }],
  }
  const solve = spinePose(joint, 0)
  if (reference.some((p, i) => norm(sub(solve(p), e.now[i])) > 4 * e.eps))
    fail('E_SUBSET', 'Close the entire packet along a straight spine first.')
  const moving = (ring: number[]) => ring.some((i) => cut(reference[i]) > e.eps)
  const creases: Segment[] = []
  const walls = new Set<number>()
  for (const { a, b, faces } of incidence(e.panels)) {
    if (faces.length !== 2 || moving(faces[0].ring) === moving(faces[1].ring)) continue
    const [x, y, z] = faces[0].ring.map((i) => reference[i])
    walls.add(Math.sign(local(frame, reference[a])[1] + local(frame, reference[b])[1]))
    creases.push({
      segmentMm: [flat(e.rest[a]), flat(e.rest[b])],
      assignment: orient(x, y, z) > 0 !== outside ? 'valley' : 'mountain',
    })
  }
  if (!walls.has(1) || !walls.has(-1)) fail('E_TARGET', 'Both walls must reach the reverse crease.')
  // Keep the two walls in separate rank bands. An inside reversal
  // lands between them, an outside one wraps around both walls.
  const ranks = [...new Set(e.panels.map((f) => f.ranks.at(-1)!))].sort((a, b) => a - b)
  for (const f of e.panels) {
    const side = f.ring.some((i) => local(frame, reference[i])[1] < -e.eps) ? 1 : -1
    const turn = moving(f.ring)
    const old = ranks.indexOf(f.ranks.at(-1)!)
    const group = turn === outside ? 2 : 1
    f.ranks.push(side * group * 2 * ranks.length + (turn ? -old : old))
  }
  e.poses.push(reference.map(spinePose(joint, 1)))
  e.motions.push({ ...joint, id: step.id, creases })
}
