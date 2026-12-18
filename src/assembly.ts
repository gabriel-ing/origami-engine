import { compile } from './index.js'
import { readJSON } from './source.js'
import type { Source } from './source.js'
import { openSaved } from './saved.js'
import { sample } from './player.js'
import type { Lesson, Mesh } from './player.js'
import { fail, FoldError } from './error.js'
import validate from './validateAssembly.js'
import type { Vec, UV } from './math.js'
import { add, cross, dot, mul, norm, orient, overlap, rotation, sub, unit } from './math.js'
import { incidence } from './chart.js'
import { transverse } from './contact.js'

type Join =
  | { kind: 'origin'; anchor: UV }
  | { kind: 'edge'; part: string; from: [UV, UV]; to: [UV, UV] }
  | { kind: 'tuck'; part: string; tab: UV; between: [UV, UV] }
interface Part {
  id: string
  unit: string
  text: string
  join: Join
  angleDeg: number
  axis?: Vec
  entryMm: Vec
}
interface Document<T> {
  version: '0.1'
  title: string
  units: { id: string; document: T }[]
  parts: Part[]
}
export type AssemblySource = Document<Source> & { format: 'assembly-instructions' }
export type Assembly = Document<Lesson> & { format: 'origami-assembly' }
export interface PlacedSheet {
  id: string
  unit: string
  sizeMm: number
  mesh: Mesh
  positionsMm: Vec[]
  ranks: number[]
}
const zero: Vec = [0, 0, 0]
const normal: Vec = [0, 0, 1]

// Evaluate material anchors barycentrically. A tuck must select a definite
// layer even when the anchor falls on an internal triangulation edge.
function anchor(part: PlacedSheet, uv: UV, strict = false) {
  const side = part.sizeMm
  const p: Vec = [(uv[0] - 0.5) * side, (uv[1] - 0.5) * side, 0]
  let result: { point: Vec; rank: number } | undefined
  for (const [i, f] of part.mesh.faces.entries()) {
    const [a, b, c] = f.vertices.map((j) => [...part.mesh.vertices[j].uvMm, 0] as Vec)
    const det = orient(a, b, c)
    const u = orient(a, p, c) / det,
      v = orient(a, b, p) / det
    if (Math.min(u, v, 1 - u - v) < -1e-9) continue
    const [x, y, z] = f.vertices.map((j) => part.positionsMm[j])
    const point = add(x, add(mul(sub(y, x), u), mul(sub(z, x), v)))
    if (strict && result && result.rank !== part.ranks[i])
      fail('E_AMBIGUOUS', 'Move the anchor away from the crease.')
    result = { point, rank: part.ranks[i] }
  }
  return result ?? fail('E_REF', 'Missing material anchor.')
}

function baseSheet(part: Part, doc: Lesson): PlacedSheet {
  const m = doc.geometry.operations.at(-1)!,
    mesh = doc.geometry.meshes[0]
  const axis = part.axis ?? normal
  if (norm(axis) < 1e-9) fail('E_TARGET', 'The placement axis must be nonzero.', '', '/axis')
  const turn = rotation([zero, axis], part.angleDeg)
  const ranks = m.endLayerHint.ranks
  const order = [...new Set(ranks)].sort((a, b) => a - b)
  return {
    id: part.id,
    unit: part.unit,
    mesh,
    sizeMm: doc.sheets[0].widthMm,
    positionsMm: sample(mesh, m, 1).map(turn),
    ranks: ranks.map((r) => order.indexOf(r)),
  }
}

function place(part: Part, doc: Lesson, others: PlacedSheet[]) {
  const sheet = baseSheet(part, doc)
  const join = part.join
  const eps = doc.sheets[0].widthMm * 1e-7
  let shift: Vec,
    rankBase = 0
  if (join.kind === 'origin') {
    if (others.length) fail('E_REF', 'Only the first unit sets the origin.')
    shift = mul(anchor(sheet, join.anchor).point, -1)
  } else {
    const host = others.find((p) => p.id === join.part)
    if (!host) fail('E_REF', 'Attach to an earlier part.', '', '/join/part')
    if (join.kind === 'edge') {
      const [a, b] = join.from.map((uv) => anchor(sheet, uv).point)
      const [c, d] = join.to.map((uv) => anchor(host, uv).point)
      shift = sub(c, a)
      if (norm(sub(a, b)) <= eps || norm(sub(add(b, shift), d)) > eps)
        fail(
          'E_TARGET',
          'The edge vectors do not match.',
          'Check the angle, lengths and endpoint order.',
          '/join',
        )
      // Equal chord and material lengths imply the complete segments are straight.
      for (const [p, pair] of [
        [sheet, join.from],
        [host, join.to],
      ] as const) {
        const [u, v] = pair
        const side = p.sizeMm
        if (Math.abs(Math.hypot(u[0] - v[0], u[1] - v[1]) * side - norm(sub(a, b))) > eps)
          fail('E_SEAM', 'An alignment segment crosses a folded crease.')
      }
      rankBase = 1 + Math.max(...others.map((p) => Math.max(...p.ranks)))
    } else {
      const [lo, hi] = join.between.map((uv) => anchor(host, uv, true))
      if (lo.rank >= hi.rank || norm(sub(lo.point, hi.point)) > eps)
        fail('E_TARGET', 'A tuck needs two coincident, ordered pocket walls.', '', '/join/between')
      if (
        [sheet, host].some((p) =>
          p.positionsMm.some((v) => Math.abs(v[2] - p.positionsMm[0][2]) > eps),
        ) ||
        Math.abs(part.entryMm[2]) > eps
      )
        fail('E_SUBSET', 'Tucks require coplanar sheets and an in-plane slide.')
      shift = sub(lo.point, anchor(sheet, join.tab, true).point)
      // The incoming tab must enter through an open edge of the pocket.
      // An edge shared by its two walls is a closed hinge, even at zero thickness.
      const start = add(lo.point, part.entryMm)
      const panels = host.mesh.faces.map(({ vertices: ring }, i) => ({
        ring,
        ranks: [host.ranks[i]],
        moving: new Set<number>(),
      }))
      for (const { a, b, faces } of incidence(panels)) {
        if (faces.length !== 2) continue
        const ranks = faces.map((f) => f.ranks[0])
        if (Math.min(...ranks) > lo.rank || Math.max(...ranks) < hi.rank) continue
        const u = host.positionsMm[a],
          v = host.positionsMm[b]
        if (
          orient(u, v, start) * orient(u, v, lo.point) < 0 &&
          orient(start, lo.point, u) * orient(start, lo.point, v) <= 0
        )
          fail(
            'E_CONTACT',
            'The tab crosses the closed spine.',
            'Enter from an open edge.',
            '/entryMm',
          )
      }
      rankBase = lo.rank + 1
      const count = Math.max(...sheet.ranks) + 1
      for (const previous of others)
        previous.ranks = previous.ranks.map((r) => (r >= rankBase ? r + count : r))
    }
  }
  sheet.positionsMm = sheet.positionsMm.map((p) => add(p, shift))
  sheet.ranks = sheet.ranks.map((r) => r + rankBase)
  return sheet
}

function contact(
  sheet: PlacedSheet,
  previous: PlacedSheet[],
  part: Part,
  budget: { pairs: number },
) {
  const eps = 1e-7
  const tucked = new Set<number>()
  const samples = norm(part.entryMm) > eps ? 32 : 0
  for (let k = 0; k <= samples; k++) {
    const t = samples ? k / samples : 1
    const positions = sheet.positionsMm.map((p) => add(p, mul(part.entryMm, 1 - t)))
    for (const other of previous) {
      const join = part.join
      const slot = join.kind === 'tuck' && join.part === other.id
      for (const face of sheet.mesh.faces) {
        const tri = face.vertices.map((i) => positions[i])
        const n = unit(cross(sub(tri[1], tri[0]), sub(tri[2], tri[0])))
        const drop = n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs)))
        const project = (p: Vec): Vec => [p[(drop + 1) % 3], p[(drop + 2) % 3], 0]
        for (const [j, g] of other.mesh.faces.entries()) {
          if (--budget.pairs < 0) fail('E_INDETERMINATE', 'Assembly contact budget exhausted.')
          const q = g.vertices.map((i) => other.positionsMm[i])
          const coincident =
            q.every((p) => Math.abs(dot(sub(p, tri[0]), n)) < eps) &&
            overlap(tri.map(project), q.map(project), eps)
          if (coincident && slot && t === 1) tucked.add(other.ranks[j])
          if ((coincident && (!slot || t === 0)) || transverse(tri, q, eps)) {
            const err = new FoldError(
              'E_CONTACT',
              'The incoming sheet crosses or overlaps ' + other.id + '.',
              'Check the entry path and joint.',
            )
            err.progress = t
            throw err
          }
        }
      }
    }
  }
  if (part.join.kind === 'tuck') {
    const id = part.join.part
    const host = previous.find((p) => p.id === id)!
    if (!samples || part.join.between.some((uv) => !tucked.has(anchor(host, uv, true).rank)))
      fail('E_TARGET', 'Slide the tab between both pocket walls from a clear start.')
  }
  return Array.from({ length: samples + 1 }, (_, i) => (samples ? i / samples : 1))
}

function build(input: unknown, saved: boolean) {
  const value = typeof input === 'string' ? readJSON(input) : input
  if (!validate(value))
    fail(
      'E_SCHEMA',
      'Invalid assembly.',
      'Check the assembly schema.',
      validate.errors[0].instancePath,
    )
  const doc = value as Assembly | AssemblySource
  if (doc.format !== (saved ? 'origami-assembly' : 'assembly-instructions'))
    fail('E_SCHEMA', 'Expected an assembly document.')
  const unitIds = new Set<string>(),
    partIds = new Set<string>()
  const reports: (ReturnType<typeof openSaved>['report'] | ReturnType<typeof compile>['report'])[] =
    []
  const units = doc.units.map(({ id, document }, i) => {
    if (unitIds.has(id)) fail('E_ID', 'Duplicate unit.', '', '/units/' + i + '/id')
    unitIds.add(id)
    try {
      const { lesson, report } = saved ? openSaved(document) : compile(document)
      reports.push(report)
      return { id, document: lesson }
    } catch (err) {
      if (err instanceof FoldError) err.path = '/units/' + i + '/document' + err.path
      throw err
    }
  })
  const lesson: Assembly = { ...doc, format: 'origami-assembly', units }
  if (new TextEncoder().encode(JSON.stringify(lesson)).length > 12000000)
    fail('E_OUTPUT', 'Assembly exceeds 12 MB.')
  const placed: PlacedSheet[] = []
  const budget = { pairs: 20000000 }
  let vertices = 0,
    faces = 0
  const samples: Record<string, number[]> = {}
  for (const [i, part] of lesson.parts.entries()) {
    try {
      if (partIds.has(part.id)) fail('E_ID', 'Duplicate part.', '', '/id')
      partIds.add(part.id)
      const unit = units.find((u) => u.id === part.unit)
      if (!unit) fail('E_REF', 'Unknown unit.', '', '/unit')
      const mesh = unit.document.geometry.meshes[0]
      vertices += mesh.vertices.length
      faces += mesh.faces.length
      if (vertices > 2000 || faces > 3000)
        fail('E_OUTPUT', 'Assembly mesh exceeds playback limits.')
      const sheet = place(part, unit.document, placed)
      samples[part.id] = contact(sheet, placed, part, budget)
      placed.push(sheet)
    } catch (err) {
      if (err instanceof FoldError) {
        err.step = part.id
        err.path = '/parts/' + i + err.path
      }
      throw err
    }
  }
  return { lesson, report: { contact: 'sampled' as const, samples, units: reports }, placed }
}
export const compileAssembly = (input: unknown) => build(input, false)
export const openAssembly = (input: unknown) => build(input, true)
export function sampleAssembly(
  result: ReturnType<typeof compileAssembly>,
  index: number,
  t: number,
) {
  if (!Number.isInteger(index) || index < 0 || index >= result.placed.length || !(t >= 0 && t <= 1))
    throw RangeError('Invalid assembly step or progress.')
  const delta = mul(result.lesson.parts[index].entryMm, 1 - t)
  return result.placed
    .slice(0, index + 1)
    .map((p, i) => ({
      ...p,
      positionsMm: p.positionsMm.map((q) => add(q, i === index ? delta : zero)),
    }))
}
