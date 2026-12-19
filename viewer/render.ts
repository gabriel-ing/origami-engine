import { drawGuides } from './guides.js'
import { layerTriangles } from './layers.js'
import { drawEdges } from './edges.js'
import { grain, lightFace, reflection, shadeLayers } from './styles.js'
import type { Style } from './styles.js'
import { cross, sub, unit, orient, dot, norm } from '../dist/math.js'
import type { Frame } from './timeline.js'
import type { Vec, UV } from '../dist/index.js'

export interface View {
  diamond?: boolean
  style: Style
  spacing: number
  thickness: number
  fit: boolean
  fast: boolean
  yaw: number
  pitch: number
  zoom: number
  map: boolean
  wire: boolean
  guides?: boolean
  creases: boolean
  layer: string
  inside: string
  outside: string
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
function onCrease(p: UV, [a, b]: [UV, UV], eps: number) {
  const u = sub([...p, 0], [...a, 0]),
    v = sub([...b, 0], [...a, 0])
  return (
    Math.abs(cross(u, v)[2]) <= eps * norm(v) && dot(u, v) >= -eps && dot(u, v) <= dot(v, v) + eps
  )
}

// Keep one bounded working set for playback, scrubbing and camera gestures.
// Full-size still frames can be much larger and are released after painting.
function buffers(ctx: CanvasRenderingContext2D, w: number, h: number) {
  return {
    image: ctx.createImageData(w, h),
    depth: new Float64Array(w * h),
    order: new Float64Array(w * h),
    faces: undefined as Int32Array | undefined,
  }
}
let scratch: ReturnType<typeof buffers> | undefined

/** Orthographic software depth buffer. Signed layer order resolves true
 * depth ties, after applying viewer-only layer offsets. */
export function render(canvas: HTMLCanvasElement, frame: Frame, view: View) {
  const { mesh, op, t, pose, side, paper, byFace, ranks } = frame
  const ctx = canvas.getContext('2d')!
  const style = view.map ? 'original' : view.style
  const shaded = style !== 'original' && style !== 'ink'
  canvas.style.filter = shaded
    ? 'drop-shadow(2px 5px 4px rgba(15,25,40,0.14)) drop-shadow(4px 12px 12px rgba(15,25,40,0.1))'
    : ''
  const pixels = canvas.clientWidth * canvas.clientHeight
  // Bound the work per frame while playing or dragging on large displays.
  if (!pixels) return
  const scale = view.fast
    ? Math.min(1, Math.sqrt(600000 / pixels))
    : Math.max(1, Math.min(2, Math.sqrt(3000000 / pixels)))
  const w = Math.max(1, Math.floor(canvas.clientWidth * scale)),
    h = Math.max(1, Math.floor(canvas.clientHeight * scale))
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  let target = view.fast ? scratch : undefined
  if (!target || target.image.width !== w || target.image.height !== h) {
    target = buffers(ctx, w, h)
    if (view.fast) scratch = target
  } else target.image.data.fill(0)
  const { image, depth, order } = target
  depth.fill(-Infinity)
  // Order is read only for covered pixels, after the first depth write.
  const faces = shaded ? (target.faces ??= new Int32Array(w * h)).fill(-1) : null
  const normals: Vec[] = []
  const ca = Math.cos(view.yaw),
    sa = Math.sin(view.yaw),
    cb = Math.cos(view.pitch),
    sb = Math.sin(view.pitch)
  const k = (Math.min(w, h) * (view.diamond && !view.map ? 0.59 : 0.72) * view.zoom) / side
  const project = ([u, v, z]: Vec): Vec => {
    const x = view.diamond ? (u - v) * Math.SQRT1_2 : u
    const y = view.diamond ? (u + v) * Math.SQRT1_2 : v
    const xx = ca * x + sa * z,
      zz = ca * z - sa * x
    return view.map
      ? [k * u + w / 2, h / 2 - k * v, 0]
      : [w / 2 + k * xx, h / 2 - k * (cb * y - sb * zz), k * (sb * y + cb * zz)]
  }
  const vertices = mesh.vertices.map(({ uvMm }, i) => project(view.map ? [...uvMm, 0] : pose[i]))

  let guideProject = project
  let lightingScale = 1
  if (view.fit && !view.map) {
    const extents = [0, 1].map((i) => [
      Math.min(...vertices.map((v) => v[i])),
      Math.max(...vertices.map((v) => v[i])),
    ])
    const k =
      Math.min(...extents.map(([a, b], i) => ((i ? h : w) * 0.76) / Math.max(1, b - a))) * view.zoom
    // Keep the original preset’s lighting while fitting all three axes uniformly.
    if (!shaded) lightingScale = k
    const fitPoint = (v: Vec) => {
      v[2] *= k
      for (const i of [0, 1])
        v[i] = (v[i] - (extents[i][0] + extents[i][1]) / 2) * k + (i ? h : w) / 2
      return v
    }
    vertices.forEach(fitPoint)
    guideProject = (p) => fitPoint(project(p))
  }
  const triangles = op
    ? layerTriangles(
        mesh,
        op,
        t,
        vertices,
        view.map ? 0 : (view.spacing / 100) * Math.min(16 * scale, Math.min(w, h) * 0.04),
        side,
        [sa, sb * ca, cb * ca],
      )
    : mesh.faces.map((f) => f.vertices.map((v) => vertices[v]))
  const outside = rgb(view.outside),
    inside = rgb(view.inside)
  mesh.faces.forEach(({ vertices: ids }, j) => {
    if (view.layer !== '' && ranks[j] !== Number(view.layer)) return
    const [a, b, c] = triangles[j]
    const det = orient(a, b, c)
    if (Math.abs(det) < 1e-8) return
    const current = unit(cross(sub(b, a), sub(c, a)))
    const stock = byFace?.[j] ?? paper
    const [p, q, r] = ids.map((i) => (op && t !== 1 ? op.startPositionsMm : pose)[i])
    const sign = Math.sign(dot(cross(sub(q, p), sub(r, p)), stock.layerAxis))
    const layer = ranks[j] * sign * Math.sign(-det)
    const { marks, side: sheetSize } = stock
    const front = det < 0 === stock.outsideUp
    const color = byFace ? rgb(front ? stock.outside : stock.inside) : front ? outside : inside
    const lightNormal =
      lightingScale === 1 ? current : unit([current[0], current[1], current[2] * lightingScale])
    const channels = view.map ? color : lightFace(style, color, lightNormal)
    normals[j] = current
    const [ua, ub, uc] = ids.map((i) => mesh.vertices[i].uvMm)
    const reflectionOffset = Math.sign(det) * (current[0] * 0.68 + current[1] * 0.42)
    const glint: number[] = []
    const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))),
      maxX = Math.min(w - 1, Math.ceil(Math.max(a[0], b[0], c[0])))
    const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))),
      maxY = Math.min(h - 1, Math.ceil(Math.max(a[1], b[1], c[1])))
    const creaseEdges: boolean[] = []
    const stroke = [a, b, c].map((p, i) => {
      const next = (i + 1) % 3,
        q = [a, b, c][next]
      const u = mesh.vertices[ids[i]].uvMm,
        v = mesh.vertices[ids[next]].uvMm
      const boundary = u.some((x, k) => x === v[k] && Math.abs(x) === sheetSize / 2)
      const marked =
        view.creases &&
        marks.some((m) => onCrease(u, m.segmentMm, 1e-7) && onCrease(v, m.segmentMm, 1e-7))
      creaseEdges[i] = marked
      if (!boundary && !view.wire && !marked) return 0
      const dx = q[0] - p[0],
        dy = q[1] - p[1],
        length = Math.hypot(dx, dy)
      glint[i] = ((0.63 * dy - 0.78 * dx) * Math.sign(det)) / length
      return (scale * (marked ? 1.12 : boundary ? 1 : 0.68) * length) / Math.abs(det)
    })
    for (let y = minY; y <= maxY; y++)
      for (let x = minX; x <= maxX; x++) {
        const u = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / det
        const v = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / det
        const r = 1 - u - v
        if (u < -1e-9 || v < -1e-9 || r < -1e-9) continue
        const d = a[2] * r + b[2] * u + c[2] * v,
          pos = x + y * w
        if (d < depth[pos] - 1e-7 || (Math.abs(d - depth[pos]) <= 1e-7 && layer < order[pos]))
          continue
        depth[pos] = d
        order[pos] = layer
        const line = v < stroke[0] || r < stroke[1] || u < stroke[2]
        let factor = 1,
          add = 0
        if (faces) {
          faces[pos] = j
          const dx = x / w - 0.5,
            dy = y / h - 0.5
          factor = 1 - 0.23 * dx - 0.29 * dy - 0.12 * (dx * dx + dy * dy)
          if (style === 'paper') {
            const frequency = 730 / sheetSize
            add = grain(
              (ua[0] * r + ub[0] * u + uc[0] * v) * frequency,
              (ua[1] * r + ub[1] * u + uc[1] * v) * frequency,
            )
          } else if (style === 'foil') {
            const shine = reflection(1.42 * dx + 0.88 * dy + reflectionOffset)
            factor *= 0.74 + shine
            add = shine * 105
          }
          // Soften the highlights away from the crease or paper edge.
          for (let edge = 0; edge < 3; edge++) {
            if (view.wire || !stroke[edge]) continue
            const distance = (edge === 0 ? v : edge === 1 ? r : u) / stroke[edge]
            if (distance < 18)
              factor *=
                1 +
                (glint[edge] * 0.34 + 0.05) * Math.exp(-distance * 0.31) -
                0.16 * Math.exp(-distance * 1.8)
          }
          if (view.wire && line) factor *= 0.5
          else if (
            line &&
            ((creaseEdges[0] && v < stroke[0]) ||
              (creaseEdges[1] && r < stroke[1]) ||
              (creaseEdges[2] && u < stroke[2]))
          )
            factor *= 0.68
        } else if (line) {
          factor = style === 'ink' ? 0.22 : view.wire ? 0.5 : 0.73
        }
        image.data[4 * pos] = channels[0] * factor + add
        image.data[4 * pos + 1] = channels[1] * factor + add
        image.data[4 * pos + 2] = channels[2] * factor + add
        image.data[4 * pos + 3] = 255
      }
  })
  if (faces)
    shadeLayers(
      image,
      depth,
      order,
      faces,
      normals,
      scale,
      style === 'matte' ? 0.36 : 0.62,
      view.fast,
    )
  if (op && (view.thickness > 0 || view.spacing > 0) && !view.map) {
    const outsideUp = paper.outsideUp
    drawEdges(
      image,
      depth,
      triangles,
      mesh,
      ranks,
      view.layer,
      view.thickness * scale,
      outsideUp ? outside : inside,
      outsideUp ? inside : outside,
    )
  }
  ctx.putImageData(image, 0, 0)
  if (view.guides && !view.layer) drawGuides(ctx, frame, guideProject, scale, view.map)
}
