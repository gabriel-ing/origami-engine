import { sample } from '../dist/player.js'
import { add, cross, mul, orient, overlap, sub, unit } from '../dist/math.js'
import type { Mesh, Operation, Vec } from '../dist/index.js'

const cache = new WeakMap<number[], number[]>()

/** Ranks describe order, not distance. Only overlapping pieces need separate
 * slots. Work in the flat reference pose, before the crane opens its wings. */
function stack(mesh: Mesh, ranks: number[], pose: Vec[], eps: number) {
  const cached = cache.get(ranks)
  if (cached) return cached
  const faces = mesh.faces
    .map(({ vertices }, i) => {
      const tri = vertices.map((v) => pose[v])
      const x = tri.map((p) => p[0]),
        y = tri.map((p) => p[1])
      return {
        rank: ranks[i],
        tri,
        left: Math.min(...x),
        right: Math.max(...x),
        top: Math.max(...y),
        bottom: Math.min(...y),
      }
    })
    .sort((a, b) => a.rank - b.rank)
  // Count from both sides so that turning the model over reverses the
  // offsets exactly, even where only part of a packet overlaps.
  function levels() {
    const slots = new Map<number, number>()
    for (const [i, a] of faces.entries()) {
      let level = slots.get(a.rank) ?? 0
      for (let j = i - 1; j >= 0; j--) {
        const b = faces[j]
        if (
          a.rank === b.rank ||
          a.left >= b.right - eps ||
          a.right <= b.left + eps ||
          a.bottom >= b.top - eps ||
          a.top <= b.bottom + eps
        )
          continue
        const below = slots.get(b.rank)!
        if (below >= level && overlap(a.tri, b.tri, eps)) level = below + 1
      }
      slots.set(a.rank, level)
    }
    return slots
  }
  const below = levels()
  faces.reverse()
  const above = levels()
  const highest = Math.max(...below.values())
  // Dense packets have many more ranks than visible layers. Compress the
  // gaps as the stack grows and bound its total spread on small canvases.
  const divisor = Math.max(1, Math.sqrt(highest), highest / 6)
  const result = mesh.faces.map(
    ({ vertices: [a, b, c] }, i) =>
      ((below.get(ranks[i])! - above.get(ranks[i])!) / (2 * divisor)) *
      Math.sign(orient(pose[a], pose[b], pose[c])),
  )
  cache.set(ranks, result)
  return result
}

/** Give each panel its own display vertices. Offsets are signed in material
 * coordinates so a packet keeps its spacing as it turns over. */
export function layerTriangles(
  mesh: Mesh,
  op: Operation,
  t: number,
  vertices: Vec[],
  spacing: number,
  side: number,
  axis: Vec,
) {
  const wings = op.kind === 'coupled' && op.joint === 'wings'
  const start = wings ? op.reference : op.startPositionsMm
  const from = spacing && t < 1 ? stack(mesh, op.startLayerHint.ranks, start, side * 1e-8) : null
  const to =
    spacing && t > 0
      ? (cache.get(op.endLayerHint.ranks) ??
        stack(mesh, op.endLayerHint.ranks, wings ? op.reference : sample(mesh, op, 1), side * 1e-8))
      : null
  return mesh.faces.map(({ vertices: ids }, i) => {
    const tri = ids.map((v) => vertices[v])
    const distance = spacing * ((1 - t) * (from?.[i] ?? 0) + t * (to?.[i] ?? 0))
    if (!distance) return tri
    const [a, b, c] = tri
    // Projection reverses Y, hence the reversed cross product.
    // The two wing bends share a root with the flat body. Translate each
    // continuous rank together, including across the bent sections.
    const direction = wings
      ? mul(axis, Math.sign(orient(start[ids[0]], start[ids[1]], start[ids[2]])))
      : unit(cross(sub(c, a), sub(b, a)))
    const shift = mul(direction, distance)
    return tri.map((v) => add(v, shift))
  })
}
