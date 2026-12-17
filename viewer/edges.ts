import { cross, dot, edges, key, mul, norm, sub, unit } from '../dist/math.js'
import type { Mesh, Vec } from '../dist/index.js'

interface Edge {
  a: Vec
  b: Vec
  normal: Vec
  folded: boolean
  bridge?: Vec
}

/** Draw a narrow side surface behind each visible paper edge. Coordinates
 * are in the viewer's pixel space. The pose and material mesh stay intact. */
export function drawEdges(
  image: ImageData,
  depth: Float64Array,
  triangles: Vec[][],
  mesh: Mesh,
  ranks: number[],
  layer: string,
  thickness: number,
  front: number[],
  back: number[],
) {
  const boundary = new Map<string, Edge>()
  const folds: Edge[] = []
  const bridges: Edge[] = []
  mesh.faces.forEach((face, j) => {
    if (layer !== '' && ranks[j] !== Number(layer)) return
    const [a, b, c] = triangles[j]
    const normal = unit(cross(sub(b, a), sub(c, a)))
    for (const [index, [i, k]] of edges(face.vertices).entries()) {
      const id = key(i, k)
      const other = boundary.get(id)
      const edge: Edge = {
        a: triangles[j][index],
        b: triangles[j][(index + 1) % 3],
        normal,
        folded: false,
      }
      if (!other) {
        boundary.set(id, edge)
        continue
      }
      // Shared edges with matching winding are interior triangulation.
      boundary.delete(id)
      // A separated fold still joins the same two material endpoints.
      // Both panels are translated rigidly, so one strip spans the gap.
      const bridge = sub(other.b, edge.a)
      if (norm(bridge) > 1e-6) {
        bridges.push({ ...edge, folded: true, bridge })
      }
      if (other.normal[2] < 0 !== normal[2] < 0) {
        edge.folded = other.folded = true
        folds.push(other, edge)
      }
    }
  })

  const { width: w, height: h, data } = image
  for (const { a, b, normal, folded, bridge } of [...boundary.values(), ...folds, ...bridges]) {
    const dir = sub(b, a)
    if (!bridge && !thickness) continue
    let wall = unit(cross(dir, bridge ?? normal))
    if (bridge && wall[2] < 0) wall = mul(wall, -1)
    if (wall[2] <= 1e-6) continue
    const [dx, dy, dz] = dir
    const [ex, ey, ez] = bridge ?? mul(normal, normal[2] < 0 ? thickness : -thickness)
    const det = dx * ey - dy * ex
    if (Math.abs(det) < 1e-8) continue
    const pigment = (bridge ? det > 0 : normal[2] < 0) ? front : back
    const light = 0.57 + 0.47 * Math.max(0, dot(wall, [-0.55, -0.77, 0.3])) + 0.12 * wall[2]
    const color = pigment.map(
      (c, i) => light * (folded ? 0.85 * c + 32 : 0.54 * c + 0.23 * (front[i] + back[i]) + 30),
    )

    // Limit each scanline to the projected strip even on a long diagonal.
    const minX = Math.max(0, Math.floor(Math.min(a[0], b[0]) + Math.min(0, ex)))
    const maxX = Math.min(w - 1, Math.ceil(Math.max(a[0], b[0]) + Math.max(0, ex)))
    const minY = Math.max(0, Math.floor(Math.min(a[1], b[1]) + Math.min(0, ey)))
    const maxY = Math.min(h - 1, Math.ceil(Math.max(a[1], b[1]) + Math.max(0, ey)))
    for (let y = minY; y <= maxY; y++) {
      let left = minX,
        right = maxX
      if (Math.abs(dy) > 1e-7) {
        const start = a[0] + ((y - a[1]) * dx) / dy
        const end = start + ex - (ey * dx) / dy
        left = Math.max(left, Math.floor(Math.min(start, end)))
        right = Math.min(right, Math.ceil(Math.max(start, end)))
      }
      for (let x = left; x <= right; x++) {
        const u = ((x - a[0]) * ey - (y - a[1]) * ex) / det
        const v = ((y - a[1]) * dx - (x - a[0]) * dy) / det
        if (u < 0 || u > 1 || v < 0 || v > 1) continue
        const p = y * w + x
        // Fill the open silhouette, keeping the edges of nested folds
        // visible through the stack instead of covering them with a wall.
        if (bridge && data[4 * p + 3] === 255) continue
        const z = a[2] + u * dz + v * ez
        if (z <= depth[p] + 1e-7) continue
        depth[p] = z
        const shine = folded ? 35 * Math.exp(-70 * (v - 0.18) ** 2) : 11
        for (let k = 0; k < 3; k++) data[4 * p + k] = color[k] * (1.06 - 0.23 * v) + shine
        data[4 * p + 3] = bridge ? 190 : 255
      }
    }
  }
}
