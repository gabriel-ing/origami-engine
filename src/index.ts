import { reverseSpine } from './spine.js'
import { fan } from './fan.js'
import { pinch, rabbitEar, swivel, coordinate } from './radial.js'
import { star } from './star.js'
import { collapseGrid } from './miura.js'
import { boundary, regions } from './references.js'
import { squashPocket, sink } from './recipes.js'
import { wings, bendWing } from './wings.js'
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
export { sample, sampleAssembly } from './player.js'
export type { Operation, Lesson, Mesh } from './player.js'
export type { Source, Step, Point } from './source.js'
export type { Vec, UV, Axis } from './math.js'

export interface CompileOptions {
  /** Strict continuous checking currently fails closed. */
  contact?: 'sampled' | 'continuous'
  /** Require the exact single-hinge Fold Studio subset. */
  output?: 'auto' | 'fold-spec'
}

/** Compile atomically. Pass raw JSON to enable duplicate-key checks. */
export function compile(input: unknown, options: CompileOptions = {}) {
  const source = parse(input),
    size = source.sheet.sizeMm
  if (options.contact === 'continuous')
    fail(
      'E_INDETERMINATE',
      'Continuous collision certification is unavailable.',
      'Use sampled checking if its coverage is sufficient.',
    )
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
  const narrowings = new Map<number, string>()
  const flaps = new Map<string, number>()

  const steps: Step[] = [],
    sourceMap: { id: string; parent: string; path: string }[] = []
  const recipes: Record<string, string> = {}
  let spread = ''
  let base = '',
    back = false,
    baseIndex = -1
  let packets: Packets | undefined
  let kiteIndex = -1,
    kiteMotion = -1
  const done = new Set<string>()
  source.steps.forEach((author, i) => {
    try {
      const prev = engine.motions.at(-1)
      if (
        prev?.kind === 'coupled' &&
        prev.joint === 'vertex' &&
        Math.abs(prev.degrees) < 180 &&
        author.op !== 'checkpoint'
      )
        fail('E_SUBSET', 'Only checkpoints may follow a raised vertex.')
      if (engine.hasActiveHinge && !['hinge', 'unfold', 'checkpoint'].includes(author.op))
        fail('E_SUBSET', 'Undo partial hinges before starting a flat fold, turnover or recipe.')
      if ((author.op === 'miuraFold' || author.op === 'pleatedStar') && i !== 0)
        fail('E_SUBSET', 'This collapse needs a fresh sheet.')
      if (
        prev?.kind === 'coupled' &&
        (prev.joint === 'miura' || prev.joint === 'star') &&
        author.op !== 'checkpoint'
      )
        fail('E_SUBSET', 'Only a checkpoint may follow this collapse.')
      if (
        prev?.kind === 'coupled' &&
        prev.joint === 'wings' &&
        author.op !== 'openBody' &&
        author.op !== 'bendWing' &&
        author.op !== 'checkpoint'
      )
        fail('E_SUBSET', 'Only body opening, wing bends or a checkpoint may follow spread wings.')
      if (['kiteBase', 'waterbombBase', 'fishBase'].includes(author.op)) {
        if (author.op === 'kiteBase') {
          // Each completed fold/unfold pair restores the original square and ranks.
          const guides = source.steps.slice(0, i)
          if (
            i % 2 ||
            !guides.every((s, j) =>
              j % 2 === 0 ? s.op === 'fold' : s.op === 'unfold' && s.of === guides[j - 1].id,
            )
          )
            fail('E_SUBSET', 'Start the kite on a fresh square or reopen each setup fold.')
          kiteIndex = i
          kiteMotion = engine.motions.length
        } else if (i !== 0) fail('E_SUBSET', 'Start this base on a fresh square.')
        recipes[author.op] = '1'
      }
      const kite = source.steps[kiteIndex]
      const release =
        author.op === 'rabbitEar' &&
        kiteIndex >= 0 &&
        (author.tip === 'se' || author.tip === 'nw') &&
        source.steps
          .slice(kiteIndex + 1, i)
          .every(
            (a) =>
              a.op === 'rabbitEar' && a.tip !== author.tip && (a.tip === 'nw' || a.tip === 'se'),
          )
      if (
        author.op === 'rabbitEar' &&
        !release &&
        prev &&
        !(prev.kind === 'coupled' && prev.joint === 'vertex')
      )
        fail(
          'E_SUBSET',
          'Select a free corner or an unused kite flap. Use packetEar for a flat stack.',
        )
      if (author.op === 'squareBase') {
        if (i !== 0 || source.sheet.up !== 'inside')
          fail('E_TARGET', 'Start with inside up and an open square.', 'Place squareBase first.')
        base = author.id
      }
      const openFan = prev?.kind === 'coupled' && prev.joint === 'fan' && prev.action !== 'close'
      if (openFan && !['petalFold', 'closeFan', 'checkpoint'].includes(author.op))
        fail('E_SUBSET', 'Finish the fan before further shaping.')
      if (author.op === 'frogBase') recipes.frogBase = '1'
      if (author.op === 'petalFold' && !openFan) {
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
      const kiteFlap = release ? (author.tip === 'se' ? kite.id : kite.id + '.first') : undefined
      const sequence = openFan ? [author] : expand(author, back, kiteFlap)
      if (author.op === 'packetEar') {
        packets = undefined
        base = ''
      }
      for (const s of sequence) {
        if (steps.length >= 500)
          fail('E_OUTPUT', 'Too many teaching steps.', 'Reduce the lesson to 500 expanded steps.')
        steps.push(s)
        sourceMap.push({ id: s.id, parent: author.id, path: '/steps/' + i })

        switch (s.op) {
          case 'vertexFold':
            coordinate(
              engine,
              s.id,
              mm(point(s.center, '/center')),
              mm(point(s.fixed, '/fixed')),
              s.creases.map((c, i) => ({
                ...c,
                point: mm(point(c.through, '/creases/' + i + '/through')),
              })),
            )
            recipes.vertexFold = '1'
            break
          case 'sinkFold':
            sink(engine, s.id, s.target, s.at)
            recipes.sinkFold = '1'
            break
          case 'swivelFold':
            swivel(engine, s.id, s.target, s.angleDeg)
            recipes.swivelFold = '1'
            break
          case 'squashFold':
            squashPocket(engine, s.id, s.target)
            recipes.squashFold = '1'
            break
          case 'pleatedStar':
            star(engine, s)
            recipes.pleatedStar = '1'
            break
          case 'miuraFold':
            collapseGrid(engine, s)
            recipes.miuraFold = '1'
            break
          case 'bendWing': {
            const side = s.target === spread + '.front' ? 1 : s.target === spread + '.back' ? -1 : 0
            if (!side || !spread)
              fail('E_REF', 'Choose a front or back wing from spreadWings.', '', '/target')
            bendWing(engine, s.id, side, s.at, s.angleDeg)
            recipes.bendWing = '1'
            break
          }
          case 'spreadWings':
          case 'openBody': {
            if (!packets || s.target !== packets.id + (s.op === 'spreadWings' ? '.wings' : '.body'))
              fail('E_REF', 'Missing wing pair or body.', 'Use a narrowed base.', '/target')
            if (s.op === 'spreadWings') {
              wings(engine, s.id, packets.reference, s.angleDeg)
              spread = s.id
            } else wings(engine, s.id, packets.reference, 0, s.gapMm)
            recipes[s.op] = s.op === 'spreadWings' ? '2' : '1'
            break
          }
          case 'insideReverseFold':
          case 'outsideReverseFold':
            if (
              !packets &&
              s.tip !== undefined &&
              s.at !== undefined &&
              engine.motions.length > 1
            ) {
              reverseSpine(engine, s, mm(point(s.tip, '/tip')))
              recipes[s.op] = '3'
              break
            }
            if (packets) {
              if (s.tip !== undefined)
                fail('E_REF', 'A narrowed packet already specifies its tip.', '', '/tip')
              packets.invert(engine, s)
            } else invert(engine, s, s.tip === undefined ? undefined : mm(point(s.tip, '/tip')))
            recipes[s.op] = packets ? '2' : '1'
            break
          case 'packetEar':
            pinch(
              engine,
              s.id,
              engine.locate(mm(point(s.center, '/center'))),
              engine.locate(mm(point(s.tip, '/tip'))),
              s.angleDeg,
              s.swing,
            )
            recipes.packetEar = '1'
            break
          case 'rabbitEar':
            rabbitEar(engine, s.id, s.tip, s.swing)
            recipes.rabbitEar = release || s.swing || recipes.rabbitEar === '2' ? '2' : '1'
            break
          case 'waterbombBase':
            collapse(engine, s.id, true)
            break
          case 'squareBase':
            baseIndex = engine.motions.length
            collapse(engine, s.id)
            recipes.squareBase = '1'
            break
          case 'fanBase':
          case 'closeFan':
            fan(engine, s.id, s.op === 'fanBase' ? 'gather' : 'close')
            recipes[s.op] = '1'
            break
          case 'petalFold':
            if (openFan || author.op === 'frogBase') {
              fan(engine, s.id, 'lift', s.target)
              recipes.petalFold = '2'
              names.set(s.id + '.tip', points[s.target.split('.').at(-1)!])
              break
            }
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
          case 'hinge':
            engine.hinge(s.id, s.target, s.crease, s.direction, s.angleDeg)
            break
          case 'unfold':
            if (release) engine.releaseKite(s.id, kiteMotion + (s.of === kite.id ? 1 : 0))
            else engine.unfold(s.id, s.of)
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
        narrowings.set(engine.motions.length, author.id)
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
  if (options.output === 'fold-spec' && lesson.format !== 'fold-spec') {
    const id = lesson.geometry.operations.find((o) => o.kind === 'coupled')!.id
    const entry = sourceMap.find((s) => s.id === id)!
    const error = new FoldError(
      'E_LAYER_ENCODING',
      'This coupled motion needs the native evaluator.',
      'Save as an engine lesson or use only rigid and hinge motions.',
      entry.path,
    )
    error.step = entry.parent
    throw error
  }
  if (new TextEncoder().encode(JSON.stringify(lesson)).length > 12000000)
    fail('E_OUTPUT', 'Resolved lesson exceeds 12 MB.', 'Reduce the number of folds.')
  const {
    operations,
    meshes: [mesh],
  } = lesson.geometry
  let validation
  try {
    validation = check(lesson, engine, engine.targetErrors)
  } catch (error) {
    if (error instanceof FoldError) {
      const entry = sourceMap.find((s) => s.id === error.step)
      if (entry) {
        error.path = entry.path
        error.step = entry.parent
      }
    }
    throw error
  }
  const report = {
    ...validation,
    recipes,
    sourceMap,
    targetsMm: Object.fromEntries(engine.targetErrors),
    points: Object.fromEntries(names),
    flaps: Object.fromEntries([...flaps].map(([name, i]) => [name, operations[i].movingFaces])),
    creases: Object.fromEntries(
      operations.filter((m) => m.creases.length).map((m) => [m.id + '.crease', m.creases]),
    ),
    edges: boundary(lesson),
    ...regions(lesson, engine, narrowings),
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
export { compileAssembly, openAssembly } from './assembly.js'
export type { Assembly, AssemblySource, PlacedSheet } from './assembly.js'
