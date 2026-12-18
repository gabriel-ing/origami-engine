import type { Engine, Segment } from './engine.js'
import type { Step } from './source.js'
import type { Vec } from './math.js'
import { incidence } from './chart.js'
import { cross, dot, flat, sub } from './math.js'
import { fail } from './error.js'

export interface Miura {
  kind: 'coupled'
  joint: 'miura'
  rows: number
  columns: number
  skew: number
  degrees: number
  size: number
}

export function validGrid(m: Miura) {
  return (
    [m.rows, m.columns].every((n) => Number.isInteger(n) && n >= 2 && n <= 12) &&
    Number.isFinite(m.size) &&
    m.size > 0 &&
    Number.isFinite(m.skew) &&
    m.skew > 0 &&
    m.skew <= 1 &&
    m.skew * m.columns < 2 * m.rows &&
    Number.isFinite(m.degrees) &&
    m.degrees > 0 &&
    m.degrees < 90 &&
    m.skew * Math.tan((m.degrees * Math.PI) / 180) < 1
  )
}

/** In each parallelogram the horizontal tangent becomes (c,0,+/-s).
 * A zigzag tangent becomes (+/-skew/c,b,0). These preserve the lengths
 * and the mutual dot product, so the two-axis collapse is rigid. */
export function miuraPose(m: Miura, t: number) {
  const angle = (t * m.degrees * Math.PI) / 180
  const c = Math.cos(angle),
    s = Math.sin(angle)
  const b = Math.sqrt(1 - (m.skew * Math.tan(angle)) ** 2)
  const h = m.size / m.rows,
    w = m.size / m.columns
  return ([x, y]: number[]): Vec => {
    const row = (y + m.size / 2) / h
    const shift = m.skew * h * (0.5 - Math.abs((row % 2) - 1))
    const column = (x - shift + m.size / 2) / w
    // Boundary cells end at the square's edge, including partial teeth.
    const i = Math.max(0, Math.min(m.columns - 1, Math.floor(column)))
    const z = (i % 2 ? -1 : 1) * (column - i - 0.5) * w * s
    return [(x - shift) * c + shift / c, y * b, z]
  }
}

type GridStep = Extract<Step, { op: 'miuraFold' }>
export function miuraSteps(s: GridStep) {
  const { rows, columns, skew, id } = s
  if (
    !validGrid({
      kind: 'coupled',
      joint: 'miura',
      rows,
      columns,
      skew,
      degrees: s.angleDeg,
      size: 1,
    })
  )
    fail(
      'E_TARGET',
      'The zigzags leave the sheet or the requested pitch would lock the grid.',
      'Reduce skew or angleDeg.',
    )
  const steps: Step[] = []
  for (let r = rows - 1; r >= 1; r--) {
    const direction = r % 2 ? 'valley' : 'mountain'
    steps.push({
      id: id + '.row' + r,
      op: 'fold',
      direction,
      from: [0.5, (r + 1) / rows],
      to: [0.5, (r - 1) / rows],
      title: 'Pleat strip ' + (rows - r),
      text:
        'Make a ' +
        direction +
        ' fold at ' +
        r +
        '/' +
        rows +
        ' of the sheet height. Bring the top strip down one row and keep the edges aligned.',
    })
  }
  const d = 0.25 / Math.max(rows, columns)
  for (let j = 1; j < columns; j++) {
    const x = j / columns,
      y = 0.5 / rows,
      offset = j * 2 <= columns ? -d : d
    const name = id + '.zig' + j
    const direction = j % 2 ? 'mountain' : 'valley'
    steps.push({
      id: name,
      op: 'fold',
      from: [x + offset, y - skew * offset],
      to: [x - offset, y + skew * offset],
      direction,
      title: 'Diagonal ' + j + ' of ' + (columns - 1),
      text:
        'Make a ' +
        direction +
        ' fold through the stack. Cross the strip centre at ' +
        j +
        '/' +
        columns +
        ' of its width, sloping right by ' +
        Math.round(skew * 100) +
        '% of the strip height.',
    })
    steps.push({
      id: name + 'Open',
      op: 'unfold',
      of: name,
      title: 'Release diagonal ' + j,
      text: 'Open only the diagonal. Keep the long accordion stacked.',
    })
  }
  for (let r = 1; r < rows; r++)
    steps.push({
      id: id + '.release' + r,
      op: 'unfold',
      of: id + '.row' + r,
      title: 'Release strip ' + r,
      text: 'Peel one strip open along its horizontal crease. Match each diagonal to its reflected neighbour.',
    })
  return [...steps, s]
}

export function collapseGrid(e: Engine, s: GridStep) {
  const joint: Miura = {
    kind: 'coupled',
    joint: 'miura',
    size: e.size,
    rows: s.rows,
    columns: s.columns,
    skew: s.skew,
    degrees: s.angleDeg,
  }
  const end = e.rest.map(miuraPose(joint, 1))
  // During collapse some precreases reverse. Assign the final sense from
  // the side of each oriented panel on which its neighbour lands.
  const creases: Segment[] = []
  for (const { a, b, faces } of incidence(e.panels)) {
    if (faces.length !== 2) continue
    const [p, q, r] = faces[0].ring.map((i) => end[i])
    const off = faces[1].ring.find((i) => i !== a && i !== b)!
    const sign = dot(cross(sub(q, p), sub(r, p)), sub(end[off], p))
    creases.push({
      segmentMm: [flat(e.rest[a]), flat(e.rest[b])],
      assignment: sign > 0 ? 'valley' : 'mountain',
    })
  }
  for (const f of e.panels) f.ranks.push(0)
  e.poses.push(end)
  e.motions.push({ ...joint, id: s.id, creases })
}
