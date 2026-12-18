import { incidence } from './chart.js'
import type { Panel } from './chart.js'
import type { Engine } from './engine.js'
import { fail } from './error.js'
import { cross, dot, mul, norm, overlap, signedAngle, sub, unit } from './math.js'
import type { Axis, Vec } from './math.js'

/** The original moving faces survive undo and every split. Their boundary
 * with the fixed sheet is the material crease, even in a folded stack. */
export function resolveHinge(e: Engine, guide: number, delta: number) {
  const fold = e.motions[guide]
  if (fold.kind !== 'hinge') fail('E_REF', 'Expected a fold crease.')
  const packet = new Set(e.panels.filter((f) => f.moving.has(guide)))
  const seam = incidence(e.panels).filter(
    ({ faces }) => faces.length === 2 && packet.has(faces[0]) !== packet.has(faces[1]),
  )
  if (!seam.length) fail('E_SEAM', 'The flap has no attached crease.')

  if (e.motions.some((m) => m.kind === 'coupled')) {
    // Multiple material seams may coincide along a folded edge. Only
    // reuse such a guide while the whole selected packet is unchanged.
    const axis = unit(sub(fold.axisMm[1], fold.axisMm[0]))
    const origin = fold.axisMm[0]
    if (
      e.motions.slice(guide).some((m) => m.kind === 'coupled') ||
      [...packet].some((f) =>
        f.ring.some((i) => norm(sub(e.now[i], e.poses[guide][i])) > 4 * e.eps),
      ) ||
      seam.some(({ a, b }) =>
        [a, b].some((i) => norm(cross(axis, sub(e.now[i], origin))) > 4 * e.eps),
      )
    )
      fail('E_SEAM', 'The folded packet has moved away from its guide.')
    checkExposure(e, packet, origin, axis, Math.sign(delta))
    return { axisMm: fold.axisMm, packet }
  }
  // Use the pre-fold pose to order the attachments along the original
  // directed axis. A single chain must still run straight in the live pose.
  const original = e.poses[guide]
  const d = unit(sub(fold.axisMm[1], fold.axisMm[0]))
  const along = (i: number) => dot(original[i], d)
  const ids = [...new Set(seam.flatMap(({ a, b }) => [a, b]))].sort((a, b) => along(a) - along(b))
  const first = ids[0],
    last = ids.at(-1)!
  const length = along(last) - along(first)
  if (ids.length !== seam.length + 1 || length <= e.eps)
    fail(
      'E_AMBIGUOUS',
      'The flap needs one connected crease.',
      'Use a single exposed flap.',
      '/target',
    )
  const axisMm: Axis = [e.now[first], e.now[last]]
  const span = sub(axisMm[1], axisMm[0])
  if (Math.abs(norm(span) - length) > e.eps * 4)
    fail('E_SEAM', 'The crease is bent or doubled back.', 'Reopen the crossing fold.', '/crease')
  const axis = unit(span)
  for (const i of ids) {
    const expected = mul(axis, along(i) - along(first))
    if (norm(sub(sub(e.now[i], axisMm[0]), expected)) > e.eps * 4)
      fail(
        'E_SEAM',
        'The crease no longer forms a straight hinge.',
        'Reopen the crossing fold.',
        '/crease',
      )
  }
  // Measure the local dihedral at every attachment. This also catches
  // repeated instructions using different names for the same crease.
  for (const { a, faces } of seam) {
    const [fixed, moving] = packet.has(faces[0]) ? [faces[1], faces[0]] : faces
    const normal = (face: Panel) =>
      face.ring
        .map((i) => cross(axis, sub(e.now[i], e.now[a])))
        .reduce((p, q) => (norm(p) > norm(q) ? p : q))
    const angle = signedAngle(axis, mul(normal(fixed), -1), normal(moving))
    if (Math.abs(angle) >= 180 - 1e-9 || Math.abs(angle + delta) >= 180 - 1e-9)
      fail(
        'E_TARGET',
        'The hinge would reach or pass a closed fold.',
        'Use a smaller angle or reopen the fold.',
        '/angleDeg',
      )
  }
  checkExposure(e, packet, axisMm[0], axis, Math.sign(delta))
  return { axisMm, packet }
}

// Check the departure side even for very small rotations. A sampled
// intersection test alone cannot tell which of two touching layers is on top.
function checkExposure(e: Engine, packet: Set<Panel>, origin: Vec, axis: Vec, sign: number) {
  const fixed = e.panels.filter((f) => !packet.has(f))
  for (const face of packet) {
    const polygon = face.ring.map((i) => e.now[i])
    const [a, b, c] = polygon
    const u = unit(sub(b, a)),
      n = unit(cross(u, sub(c, a))),
      v = cross(n, u)
    const project = (p: Vec): Vec => [dot(p, u), dot(p, v), 0]
    const local = polygon.map(project)
    for (const other of fixed) {
      if (other.ring.some((i) => Math.abs(dot(n, sub(e.now[i], a))) > e.eps)) continue
      if (
        !overlap(
          local,
          other.ring.map((i) => project(e.now[i])),
          e.eps,
        )
      )
        continue
      if (Math.abs(n[2]) < 1 - 1e-10)
        fail('E_SUBSET', 'Cannot separate overlapping layers on a tilted panel.')
      const order = face.ranks.at(-1)! - other.ranks.at(-1)!
      if (!order || polygon.some((p) => order * sign * cross(axis, sub(p, origin))[2] < -e.eps))
        fail(
          'E_TRAPPED',
          'Another layer covers this flap.',
          'Reverse the direction or expose the flap.',
          '/target',
        )
    }
  }
}
