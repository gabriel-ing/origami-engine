import { validVertex } from './radial.js'
import { validFrame } from './pocket.js'
import { compile, compileAssembly, openAssembly } from './index.js'
import { readJSON } from './source.js'
import { Chart } from './chart.js'
import { validGrid } from './miura.js'
import { validBends } from './wings.js'
import { check } from './check.js'
import { fail } from './error.js'
import { norm, sub } from './math.js'
import type { Lesson, Operation } from './player.js'

function requireField(ok: unknown, path: string): asserts ok {
  if (!ok)
    fail(
      'E_LESSON',
      'Invalid or unsupported saved lesson.',
      'Open a lesson exported by this engine.',
      path,
    )
}

const text = (v: unknown) => typeof v === 'string' && /\S/.test(v)
const color = (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
const vector = (v: unknown, n: number) =>
  Array.isArray(v) && v.length === n && v.every(Number.isFinite)
const vec = (v: unknown) => vector(v, 3)
const uv = (v: unknown) => vector(v, 2)
const pose = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every(vec)
const angle = (n: number) => Number.isFinite(n) && n > 0 && n < 180

function ids(items: { id: string }[], path: string) {
  const names = new Set<string>()
  for (const [i, item] of items.entries()) {
    requireField(
      text(item?.id) && /^[a-z][a-zA-Z0-9_.]*$/.test(item.id) && !names.has(item.id),
      path + '/' + i + '/id',
    )
    names.add(item.id)
  }
  return names
}

function motion(m: Operation, n: number, faces: Set<string>, path: string, size: number) {
  requireField(pose(m.startPositionsMm, n), path + '/startPositionsMm')
  for (const hint of [m.startLayerHint, m.endLayerHint]) {
    requireField(
      vec(hint?.axis) &&
        hint.axis.join() === '0,0,1' &&
        vector(hint.ranks, faces.size) &&
        hint.ranks.every(Number.isSafeInteger),
      path + '/ranks',
    )
  }
  requireField(
    Number.isInteger(m.durationMs) &&
      m.durationMs >= 1400 &&
      m.durationMs <= 60000 &&
      m.easing === 'smoothstep',
    path + '/durationMs',
  )
  requireField(Array.isArray(m.layers) && !m.layers.length, path + '/layers')
  requireField(
    Array.isArray(m.creases) &&
      m.creases.every(
        (c) =>
          c?.sheet === m.sheet &&
          text(c.id) &&
          c.establishedAt === 1 &&
          ['mountain', 'valley'].includes(c.assignment) &&
          Array.isArray(c.segmentMm) &&
          c.segmentMm.length === 2 &&
          c.segmentMm.every(uv) &&
          c.segmentMm[0].some((v, i) => v !== c.segmentMm[1][i]),
      ),
    path + '/creases',
  )
  if (m.kind === 'hinge' || m.kind === 'rigid') {
    requireField(pose(m.axisMm, 2) && norm(sub(...m.axisMm)) > 0, path + '/axisMm')
    const degrees = Math.abs(m.angleDeg)
    requireField(
      Number.isFinite(m.angleDeg) && (degrees === 180 || (m.kind === 'hinge' && angle(degrees))),
      path + '/angleDeg',
    )
    if (m.kind === 'hinge')
      requireField(
        Array.isArray(m.movingFaces) &&
          m.movingFaces.length &&
          new Set(m.movingFaces).size === m.movingFaces.length &&
          m.movingFaces.every((id) => faces.has(id)),
        path + '/movingFaces',
      )
    return
  }
  requireField(m.kind === 'coupled', path + '/kind')
  if ((m.joint === 'reverse' || m.joint === 'squash') && m.frame !== undefined)
    requireField(
      validFrame(m.frame, size) && (m.joint !== 'squash' || norm(m.frame.origin) === 0),
      path + '/frame',
    )
  switch (m.joint) {
    case 'sink':
      requireField(
        validFrame(m.frame, size) &&
          norm(m.frame.origin) === 0 &&
          Number.isFinite(m.depth) &&
          m.depth > 0 &&
          m.depth < size / 2,
        path + '/sink',
      )
      break
    case 'fan':
      requireField(
        m.size === size &&
          Array.isArray(m.petals) &&
          m.petals.every((x) => Number.isInteger(x) && x >= 0 && x < 4) &&
          new Set(m.petals).size === m.petals.length &&
          ((m.action === 'gather' && !m.petals.length) ||
            (m.action === 'lift' && m.petals.length) ||
            (m.action === 'close' && m.petals.length === 4)),
        path + '/fan',
      )
      break
    case 'vertex':
      requireField(validVertex(m, size), path + '/vertex')
      break
    case 'waterbomb':
    case 'square':
    case 'squash':
    case 'petal':
      requireField(Number.isFinite(m.scale) && m.scale > 0, path + '/scale')
      break
    case 'spine':
      requireField(
        validFrame(m.frame, size) &&
          norm(m.frame.origin) === 0 &&
          pose(m.reference, n) &&
          Array.isArray(m.bends) &&
          m.bends.length > 0 &&
          m.bends.length <= 6 &&
          m.bends.every(
            (b, i) =>
              b &&
              Number.isFinite(b.root) &&
              b.root > (m.bends[i - 1]?.root ?? 0) &&
              b.root < size &&
              Number.isFinite(b.degrees) &&
              angle(Math.abs(b.degrees)),
          ),
        path + '/spine',
      )
      break
    case 'reverse':
      requireField(angle(m.degrees) && typeof m.outside === 'boolean', path + '/degrees')
      break
    case 'pleat':
      requireField(
        pose(m.reference, n) &&
          (m.side === 1 || m.side === -1) &&
          Array.isArray(m.bends) &&
          m.bends.length >= 1 &&
          m.bends.length <= 4 &&
          m.bends.every(
            (b, i) =>
              angle(b?.degrees) && Number.isFinite(b.root) && b.root > (m.bends[i - 1]?.root ?? 0),
          ),
        path + '/bends',
      )
      break
    case 'star':
      requireField(
        [8, 16].includes(m.points) &&
          Number.isFinite(m.degrees) &&
          m.degrees >= 1 &&
          m.degrees <= 65,
        path + '/star',
      )
      break
    case 'miura':
      requireField(m.size === size && validGrid(m), path + '/miura')
      break
    case 'wings':
      requireField(
        pose(m.reference, n) &&
          vector(m.sides, n) &&
          m.sides.every((s) => [-1, 0, 1].includes(s)) &&
          Number.isFinite(m.depth) &&
          m.depth > 0 &&
          angle(m.degrees) &&
          m.degrees <= 90 &&
          Number.isFinite(m.opening) &&
          m.opening >= 0 &&
          m.opening <= Math.PI / 2 &&
          validBends(m),
        path + '/wings',
      )
      break
    default:
      fail(
        'E_LESSON',
        'Unsupported coupled motion.',
        'Use a matching engine version.',
        path + '/joint',
      )
  }
}

/** Accept the single-sheet, one-run-per-step subset emitted by resolve().
 * Never use a file's own report as evidence that its geometry is playable. */
export function openSaved(input: unknown) {
  const lesson = input as Lesson
  requireField(lesson?.format === 'fold-spec' || lesson?.format === 'origami-engine', '/format')
  requireField(
    lesson.specVersion === '1.0.0-draft.1' && lesson.defaultLocale === 'en',
    '/specVersion',
  )
  requireField(
    text(lesson.metadata?.title?.en) && ['A', 'B'].includes(lesson.metadata.materialOutside),
    '/metadata',
  )
  requireField(Array.isArray(lesson.sheets) && lesson.sheets.length === 1, '/sheets')
  const sheet = lesson.sheets[0]
  requireField(
    text(sheet?.id) &&
      sheet.widthMm === sheet.heightMm &&
      color(sheet.front?.color) &&
      color(sheet.back?.color),
    '/sheets/0',
  )
  const chart = new Chart(sheet.widthMm)
  const meshes = lesson.geometry?.meshes
  requireField(Array.isArray(meshes) && meshes.length === 1, '/geometry/meshes')
  const mesh = meshes[0],
    path = '/geometry/meshes/0'
  requireField(text(mesh?.id) && mesh.sheet === sheet.id, path)
  const { vertices, faces } = mesh
  requireField(
    Array.isArray(vertices) && vertices.length >= 4 && vertices.length <= 2000,
    path + '/vertices',
  )
  requireField(Array.isArray(faces) && faces.length >= 2 && faces.length <= 3000, path + '/faces')
  ids(vertices, path + '/vertices')
  const faceIds = ids(faces, path + '/faces')
  chart.poses = [
    vertices.map(({ uvMm }, i) => {
      requireField(
        uv(uvMm) && uvMm.every((x) => Math.abs(x) <= chart.size / 2 + chart.eps),
        path + '/vertices/' + i,
      )
      return [...uvMm, 0]
    }),
  ]
  const used = new Set<number>()
  chart.panels = faces.map(({ vertices: ring }, i) => {
    requireField(
      vector(ring, 3) && ring.every((j) => Number.isInteger(j) && j >= 0 && j < vertices.length),
      path + '/faces/' + i,
    )
    ring.forEach((j) => used.add(j))
    return { ring, ranks: [], moving: new Set<number>() }
  })
  requireField(used.size === vertices.length, path + '/vertices')

  const steps = lesson.instructions?.steps,
    ops = lesson.geometry.operations
  requireField(Array.isArray(steps) && steps.length && steps.length <= 500, '/instructions/steps')
  requireField(
    Array.isArray(ops) && ops.length && ops.length <= steps.length,
    '/geometry/operations',
  )
  ids(steps, '/instructions/steps')
  ids(ops, '/geometry/operations')
  let next = 0
  for (const [i, s] of steps.entries()) {
    const path = '/instructions/steps/' + i
    requireField(text(s.title?.en) && text(s.body?.en) && Array.isArray(s.runs), path)
    if (!s.runs.length && i > 0) continue
    const run = s.runs[0]
    requireField(
      s.runs.length === 1 &&
        run?.operation === s.id &&
        run.from === 0 &&
        run.to === 1 &&
        ops[next]?.id === s.id,
      path + '/runs',
    )
    next++
  }
  requireField(next === ops.length, '/geometry/operations')
  requireField(
    ops.some((m) => m.kind === 'coupled') === (lesson.format === 'origami-engine'),
    '/format',
  )
  for (const [i, m] of ops.entries()) {
    const path = '/geometry/operations/' + i
    requireField(m.mesh === mesh.id && m.sheet === sheet.id, path)
    motion(m, vertices.length, faceIds, path, chart.size)
    if (i === 0)
      requireField(
        m.startPositionsMm.every((p, j) => norm(sub(p, chart.rest[j])) <= chart.eps),
        path + '/startPositionsMm',
      )
    else
      requireField(
        m.startLayerHint.ranks.every((r, j) => r === ops[i - 1].endLayerHint.ranks[j]),
        path + '/startLayerHint',
      )
  }
  const { metrics, ...validation } = check(lesson, chart)
  const { strain, seamMm, angleDeg } = metrics
  return {
    lesson,
    report: { kind: 'replay', ...validation, metrics: { strain, seamMm, angleDeg } },
  }
}

/** Only the viewer opts into resolved files. Keep compile() source-only. */
export function openDocument(text: string) {
  const doc = readJSON(text)
  if (!doc || typeof doc !== 'object' || Array.isArray(doc))
    fail('E_SCHEMA', 'Expected a JSON object.', 'Open instructions or a saved lesson.')
  if ('format' in doc && doc.format === 'assembly-instructions') return compileAssembly(doc)
  if ('format' in doc && doc.format === 'origami-assembly') return openAssembly(doc)
  if ('format' in doc && (doc.format === 'fold-spec' || doc.format === 'origami-engine'))
    return openSaved(doc)
  return compile(doc)
}
