import type { Vec } from '../dist/index.js'
import { sample } from '../dist/player.js'
import type { Frame } from './timeline.js'

type Project = (p: Vec) => Vec

// A crease is on the material, even when other layers overlap it on screen.
export function drawGuides(
  ctx: CanvasRenderingContext2D,
  frame: Frame,
  project: Project,
  scale: number,
  map: boolean,
) {
  const { mesh, op, pose, t } = frame
  if (!op || t === 1) return
  const vertices = new Map(mesh.vertices.map(({ uvMm }, i) => [uvMm.join(), i]))
  const xy = mesh.vertices.map(({ uvMm }, i) => project(map ? [...uvMm, 0] : pose[i]))
  ctx.save()
  ctx.lineJoin = 'round'
  function stroke(path: Path2D, color: string, width: number) {
    for (const [ink, size] of [
      ['#ffffffed', width + 2.5],
      [color, width],
    ] as const) {
      ctx.strokeStyle = ink
      ctx.lineWidth = size * scale
      ctx.stroke(path)
    }
  }
  function line(i: number, j: number, mountain: boolean) {
    let [x, y] = xy[i],
      [u, v] = xy[j]
    if (u < x || (u === x && v < y)) {
      ;[x, y, u, v] = [u, v, x, y]
    }
    const length = Math.hypot(u - x, v - y)
    if (length < 0.01) return
    const path = new Path2D()
    path.moveTo(x, y)
    path.lineTo(u, v)
    ctx.setLineDash((mountain ? [10, 4, 2, 4] : [7, 5]).map((n) => n * scale))
    // Keep the pattern continuous across triangulation splits.
    ctx.lineDashOffset = (x * (u - x) + y * (v - y)) / length
    stroke(path, mountain ? '#b63517' : '#0058af', 2.4)
  }
  for (const {
    segmentMm: [a, b],
    assignment,
  } of op.creases) {
    const i = vertices.get(a.join()),
      j = vertices.get(b.join())
    // Stacked layers can have opposite material assignments on the same
    // projected line. In the folded view show the direction of the action.
    const mountain = !map && op.kind === 'hinge' ? op.angleDeg < 0 : assignment === 'mountain'
    if (i !== undefined && j !== undefined) line(i, j, mountain)
  }
  // Reopening or rotating an existing hinge emits no new crease.
  if (op.kind === 'hinge' && !op.creases.length) {
    const moving = new Set(op.movingFaces)
    const edges = new Map<number, boolean>()
    for (const { id, vertices } of mesh.faces) {
      for (let k = 0; k < 3; k++) {
        const i = vertices[k],
          j = vertices[(k + 1) % 3]
        const key = Math.min(i, j) * mesh.vertices.length + Math.max(i, j)
        if (edges.has(key) && edges.get(key) !== moving.has(id)) line(i, j, op.angleDeg < 0)
        edges.set(key, moving.has(id))
      }
    }
  }
  ctx.setLineDash([])
  ctx.lineDashOffset = 0
  if (!map) {
    // Use one real material point with a long, readable projected motion.
    const end = sample(mesh, op, 1)
    let best = 14 * scale,
      arrow: Path2D | undefined
    for (const [i, p] of op.startPositionsMm.entries()) {
      const [x, y] = project(p),
        [u, v] = project(end[i])
      const length = Math.hypot(u - x, v - y)
      if (length <= best) continue
      best = length
      const bend = Math.min(48 * scale, length * 0.28)
      const cx = (x + u) / 2 + ((v - y) * bend) / length,
        cy = (y + v) / 2 - ((u - x) * bend) / length
      const angle = Math.atan2(v - cy, u - cx)
      const head = Math.min(12 * scale, length * 0.32)
      arrow = new Path2D()
      arrow.arc(x, y, 3 * scale, 0, 2 * Math.PI)
      arrow.moveTo(x, y)
      arrow.quadraticCurveTo(cx, cy, u, v)
      for (const a of [angle - 0.52, angle + 0.52]) {
        arrow.moveTo(u, v)
        arrow.lineTo(u - head * Math.cos(a), v - head * Math.sin(a))
      }
    }
    ctx.lineCap = 'round'
    if (arrow) stroke(arrow, '#30204f', 2.8)
  }
  ctx.restore()
}
