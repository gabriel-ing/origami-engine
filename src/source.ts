import validate from './validate.js'
import { fail, FoldError } from './error.js'
import type { UV } from './math.js'
import type { Direction } from './engine.js'

export const points: Record<string, UV> = {
  topLeft: [0, 1],
  topRight: [1, 1],
  bottomLeft: [0, 0],
  bottomRight: [1, 0],
  sw: [0, 0],
  se: [1, 0],
  ne: [1, 1],
  nw: [0, 1],
  west: [0, 0.5],
  east: [1, 0.5],
  south: [0.5, 0],
  north: [0.5, 1],
  center: [0.5, 0.5],
}
export type Point = string | UV
export type Step = { id: string; text: string; title?: string; durationMs?: number } & (
  | {
      op: 'fold'
      from: Point
      to: Point
      layers?: 'exposed' | 'all' | 'previous'
      direction?: Direction
    }
  | { op: 'hinge'; target: string; crease: string; direction: Direction; angleDeg: number }
  | { op: 'unfold'; of: string }
  | { op: 'turnOver'; axis: 'x' | 'y' }
  | {
      op:
        | 'checkpoint'
        | 'squareBase'
        | 'waterbombBase'
        | 'kiteBase'
        | 'fishBase'
        | 'fanBase'
        | 'frogBase'
        | 'closeFan'
    }
  | { op: 'sinkFold'; target: string; at: number }
  | { op: 'swivelFold'; target: string; angleDeg: number }
  | {
      op: 'vertexFold'
      center: Point
      fixed: Point
      creases: { through: Point; direction: Direction; angleDeg?: number }[]
    }
  | { op: 'rabbitEar'; tip: 'nw' | 'ne' | 'se' | 'sw'; swing?: 'left' | 'right' }
  | {
      op: 'packetEar'
      center: Point
      tip: Point
      angleDeg: number
      swing: 'left' | 'right'
      layers: 'all'
    }
  | { op: 'petalFold' | 'narrowPoints' | 'squashFold'; target: string }
  | {
      op: 'insideReverseFold' | 'outsideReverseFold'
      target: string
      crease: string
      tip?: Point
      at?: number
      angleDeg: number
    }
  | { op: 'spreadWings'; target: string; angleDeg: number }
  | { op: 'pleatedStar'; points: 8 | 16; angleDeg: number }
  | { op: 'miuraFold'; rows: number; columns: number; skew: number; angleDeg: number }
  | { op: 'bendWing'; target: string; at: number; angleDeg: number }
  | { op: 'openBody'; target: string; gapMm: number }
)
export interface Source {
  format: 'fold-instructions'
  version: '0.1'
  title: string
  profile?: 'core' | 'compound'
  sheet: { sizeMm: number; outside: string; inside: string; up: 'outside' | 'inside' }
  steps: Step[]
}

// JSON.parse checks the grammar. A string token followed by a colon is always
// an object key. Decode escapes before comparing keys in that object's scope.
export function readJSON(text: string) {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (err) {
    fail('E_SCHEMA', String(err), 'Supply valid JSON.')
  }
  const scopes: Set<string>[] = []
  for (const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]/g)) {
    if (token === '{') scopes.push(new Set())
    else if (token === '}') scopes.pop()
    else if (token.endsWith(':')) {
      const name = JSON.parse(token.slice(0, -1)),
        seen = scopes.at(-1)!
      if (seen.has(name)) fail('E_SCHEMA', 'Duplicate key ' + name, 'Keep one value per key.')
      seen.add(name)
    }
  }
  return value
}
export function parse(input: unknown): Source {
  const value = typeof input === 'string' ? readJSON(input) : input
  const doc = value as Source
  if (!validate(value)) {
    const issues = validate.errors
    const issue =
      issues.find(
        (e) =>
          !e.schemaPath.includes('/oneOf/') &&
          !['oneOf', 'if'].includes(e.schemaPath.split('/').at(-1)!),
      ) ?? issues[0]
    const field = issue.params.unevaluatedProperty ?? issue.params.missingProperty
    const path = issue.instancePath + (field ? '/' + field : '')
    const err = new FoldError(
      path === '/profile' ? 'E_UNSUPPORTED_PROFILE' : 'E_SCHEMA',
      issue.message,
      'Check the operation and its allowed fields in the 0.1 schema.',
      path,
    )
    const step = /^\/steps\/(\d+)/.exec(path)
    if (step) err.step = doc.steps[Number(step[1])]?.id
    throw err
  }
  const names = new Set(Object.keys(points))
  doc.steps.forEach(({ id }, i) => {
    if (names.has(id)) {
      const err = new FoldError(
        'E_ID',
        id + ' is reserved or already used.',
        'Use a unique step ID.',
        '/steps/' + i + '/id',
      )
      err.step = id
      throw err
    }
    names.add(id)
  })
  return doc
}
