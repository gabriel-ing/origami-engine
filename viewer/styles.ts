import { dot } from '../dist/math.js'
import type { Vec } from '../dist/index.js'

export const styles = {
  paper: 'Natural paper',
  matte: 'Soft matte',
  foil: 'Metallic foil',
  ink: 'Ink diagram',
  original: 'Original',
}
export type Style = keyof typeof styles

/** Light the side that faces the camera, regardless of triangle winding. */
export function lightFace(style: Style, color: number[], normal: Vec) {
  if (style === 'original')
    return color.map((c) => c * (0.55 + 0.53 * Math.abs(dot(normal, [0.4, -0.25, 0.88]))))
  const sign = Math.sign(normal[2])
  const key = Math.max(0, sign * dot(normal, [-0.56, -0.69, 0.46]))
  const fill = Math.max(0, sign * dot(normal, [0.8, -0.45, 0.39]))
  const front = Math.abs(normal[2])
  if (style === 'ink') return color.map((c) => 150 + c * 0.34 + key * 15)
  if (style === 'matte') return color.map((c) => c * (0.63 + 0.55 * key + 0.15 * fill) + 14)
  if (style === 'foil') return color.map((c) => c * (0.48 + 0.7 * key + 0.23 * fill))
  const light = 0.52 + 0.64 * key + 0.16 * fill + 0.07 * front
  const sheen =
    18 * Math.max(0, sign * dot(normal, [-0.335, -0.405, 0.846])) ** 12 + 9 * (1 - front) ** 3
  return color.map((c, i) => c * light + sheen + (i === 2 ? 8 : 2) * (1 - key))
}

// Sample in material coordinates so the fibres follow the sheet during folds.
function noise(x: number, y: number) {
  let h = Math.imul(Math.floor(x), 1597334677) ^ Math.imul(Math.floor(y), 3812015801)
  h = Math.imul(h ^ (h >>> 15), 2246822519)
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296 - 0.5
}
export function grain(u: number, v: number) {
  return noise(u, v) * 13 + noise(u * 0.37, v * 0.37) * 5 + noise(u * 0.3, v * 2.1) * 4
}

/** Broad and narrow reflections from two softboxes. */
export function reflection(t: number) {
  const d = t - Math.floor(t)
  return 1 / (1 + 155 * (d - 0.32) ** 2) + 0.52 / (1 + 1600 * (d - 0.79) ** 2)
}

/** Approximate contact shadows from the visible depth and stacking order.
 * Compare against the local face plane so a sloping panel never shadows itself. */
export function shadeLayers(
  image: ImageData,
  depth: Float64Array,
  order: Float64Array,
  faces: Int32Array,
  normals: Vec[],
  scale: number,
  strength: number,
  fast: boolean,
) {
  const { width: w, data } = image
  const probes = [
    [-1, -1, 0.23],
    [-3, -2, 0.18],
    [-4, -6, 0.13],
    [-9, -10, 0.08],
    [1, -1, 0.12],
    [-1, 1, 0.12],
    [3, -5, 0.07],
    [-5, 3, 0.07],
  ].map(([x, y, weight]) => {
    const dx = Math.round(x * scale),
      dy = Math.round(y * scale)
    return { dx, dy, offset: dy * w + dx, weight }
  })
  const count = fast ? 4 : probes.length
  for (let p = 0; p < faces.length; p++) {
    const face = faces[p]
    if (face < 0) continue
    const n = normals[face]
    const x = p % w
    let shadow = 0
    for (let i = 0; i < count; i++) {
      const { dx, dy, offset, weight } = probes[i]
      const q = p + offset
      if (
        q < 0 ||
        q >= faces.length ||
        x + dx < 0 ||
        x + dx >= w ||
        faces[q] < 0 ||
        faces[q] === face
      )
        continue
      const dz = depth[q] - depth[p] + (n[0] * dx + n[1] * dy) / n[2]
      if (Math.abs(dz) < 1e-5 ? order[q] > order[p] : dz > 0.01) shadow += weight
    }
    if (!shadow) continue
    const brightness = 1 - strength * shadow
    data[p * 4] *= brightness
    data[p * 4 + 1] *= brightness
    data[p * 4 + 2] *= brightness
  }
}
