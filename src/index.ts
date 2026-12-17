import { squashPocket } from './recipes.js'
import { wings } from './wings.js'
import { Packets } from './packet.js'
import { check } from './check.js'
import { collapse, lift, expand, invert } from './recipes.js'
import type { Step } from './source.js'
import { Engine } from './engine.js'
import { fail, FoldError } from './error.js'
import { parse, points } from './source.js'
import type { Point } from './source.js'
import { resolve } from './player.js'
import type { Vec } from './math.js'

export { parse, FoldError, Engine }
export { sample } from './player.js'
export type { Operation, Lesson, Mesh } from './player.js'
export type { Source, Step, Point } from './source.js'
export type { Vec, UV, Axis } from './math.js'

/** Compile atomically. Pass raw JSON to enable duplicate-key checks. */
export function compile(input: unknown) {
  const source = parse(input),
    size = source.sheet.sizeMm
  const engine = new Engine(size)
  const names = new Map(Object.entries(points))
  const point = (p: Point, field: string) => {
    const uv = typeof p === 'string' ? names.get(p) : p
    if (!uv)
      fail(
        'E_REF',
        'Unknown point ' + p,
        'Use a built-in point, UV pair or earlier fold.tip.',
        field,
      )
    return uv
  }
  const mm = ([x, y]: number[]): Vec => [(x - 0.5) * size, (y - 0.5) * size, 0]
  const flaps = new Map<string, number>()

  const steps: Step[] = [],
    sourceMap: { id: string; parent: string; path: string }[] = []
  const recipes: Record<string, string> = {}
  let base = '',
    back = false,
    baseIndex = -1
  let packets: Packets | undefined
  const done = new Set<string>()
  source.steps.forEach((author, i) => {
    try {
      const prev = engine.motions.at(-1)
      if (
        prev?.kind === 'coupled' &&
        prev.joint === 'wings' &&
        author.op !== 'openBody' &&
        author.op !== 'checkpoint'
      )
        fail('E_SUBSET', 'Only body opening or a checkpoint may follow spread wings.')
      if (author.op === 'squareBase') {
        if (i !== 0 || source.sheet.up !== 'inside')
          fail('E_TARGET', 'Start with inside up and an open square.', 'Place squareBase first.')
        base = author.id
      }
      if (author.op === 'petalFold') {
        if (!base || ![base + '.front', base + '.back'].includes(author.target))
          fail(
            'E_REF',
            'Unknown flap ' + author.target,
            'Use an active square base flap.',
            '/target',
          )
        if (done.has(author.target) || author.target !== base + (back ? '.back' : '.front'))
          fail(
            'E_TRAPPED',
            'This flap is already folded or underneath.',
            'Check the turnover and target flap.',
            '/target',
          )
      }
      if (author.op === 'fold' || (author.op === 'turnOver' && author.axis !== 'y')) base = ''
      if (
        author.op === 'narrowPoints' &&
        (!base || author.target !== base || done.size !== 2 || back || packets)
      )
        fail('E_REF', 'Narrowing requires both completed petals with the first side up.')
      if (author.op === 'fold' || author.op === 'unfold' || author.op === 'turnOver')
        packets = undefined
      for (const s of expand(author, back)) {
        if (steps.length >= 500)
          fail('E_OUTPUT', 'Too many teaching steps.', 'Reduce the lesson to 500 expanded steps.')
        steps.push(s)
        sourceMap.push({ id: s.id, parent: author.id, path: '/steps/' + i })

        switch (s.op) {
          case 'squashFold':
            squashPocket(engine, s.id, s.target)
            recipes.squashFold = '1'
            break
          case 'spreadWings':
          case 'openBody': {
            if (!packets || s.target !== packets.id + (s.op === 'spreadWings' ? '.wings' : '.body'))
              fail('E_REF', 'Missing wing pair or body.', 'Use a narrowed base.', '/target')
            if (s.op === 'spreadWings') wings(engine, s.id, s.angleDeg)
            else wings(engine, s.id, 0, s.gapMm)
            recipes[s.op] = '1'
            break
          }
          case 'insideReverseFold':
          case 'outsideReverseFold':
            if (packets) packets.invert(engine, s)
            else invert(engine, s)
            recipes[s.op] = '1'
            break
          case 'squareBase':
            baseIndex = engine.motions.length
            collapse(engine, s.id)
            recipes.squareBase = '1'
            break
          case 'petalFold':
            lift(engine, s.id)
            recipes.petalFold = '1'
            names.set(s.id + '.tip', points[back ? 'sw' : 'ne'])
            done.add(s.target)
            break
          case 'fold': {
            const from = point(s.from, '/from')
            flaps.set(s.id + '.flap', engine.motions.length)
            engine.fold(s.id, mm(from), mm(point(s.to, '/to')), s.direction, s.layers)
            names.set(s.id + '.tip', from)
            break
          }
          case 'unfold':
            engine.unfold(s.id, s.of)
            flaps.delete(s.of + '.flap')
            break
          case 'turnOver':
            engine.turnOver(s.id, s.axis)
            back = !back
            break
          case 'checkpoint':
            if (!i) fail('E_NO_POSE', 'A checkpoint needs an earlier pose.', 'Start with a motion.')
            break
          default:
            fail('E_SUBSET', s.op + ' has no verified motion.', 'Use a supported operation.', '/op')
        }
      }
      if (author.op === 'narrowPoints') {
        packets = new Packets(author.id, engine)
        recipes.narrowPoints = '1'
        base = ''
      }
    } catch (error) {
      if (error instanceof FoldError) {
        error.step = author.id
        error.path = '/steps/' + i + error.path
      }
      throw error
    }
  })
  const lesson = resolve(engine, { ...source, steps })
  if (new TextEncoder().encode(JSON.stringify(lesson)).length > 12000000)
    fail('E_OUTPUT', 'Resolved lesson exceeds 12 MB.', 'Reduce the number of folds.')
  const {
    operations,
    meshes: [mesh],
  } = lesson.geometry
  const report = {
    ...check(lesson, engine),
    recipes,
    sourceMap,
    targetsMm: Object.fromEntries(engine.targetErrors),
    points: Object.fromEntries(names),
    flaps: Object.fromEntries([...flaps].map(([name, i]) => [name, operations[i].movingFaces])),
    creases: Object.fromEntries(
      operations.filter((m) => m.creases.length).map((m) => [m.id + '.crease', m.creases]),
    ),
    edges: Object.fromEntries(
      ['south', 'east', 'north', 'west'].map((name, i) => {
        const axis = (i + 1) % 2
        return [
          name,
          mesh.vertices
            .filter((v) => v.uvMm[axis] === mesh.vertices[i].uvMm[axis])
            .sort((a, b) => (i < 2 ? 1 : -1) * (a.uvMm[i % 2] - b.uvMm[i % 2]))
            .map((v) => v.id),
        ]
      }),
    ),
  }

  if (baseIndex >= 0) {
    for (const [key, layer] of [
      ['front', 3],
      ['back', -3],
    ] as const)
      report.flaps[operations[baseIndex].id + '.' + key] = mesh.faces
        .filter((_, j) => operations[baseIndex].endLayerHint.ranks[j] === layer)
        .map((f) => f.id)
  }
  return { lesson, report }
}
