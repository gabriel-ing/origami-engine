import { reverse } from './kinematics.js'
import { add, cross, dot, mul, norm, sub, unit } from './math.js'
import type { Vec } from './math.js'
import type { Motion } from './engine.js'
import { fail } from './error.js'

/** Local x follows the spine towards the selected end. Local y points
 * into the fixed wall. Selecting the other tip reflects the chart. */
export interface Frame {
  x: Vec
  y: Vec
  origin: Vec
}
export const identity: Frame = { x: [1, 0, 0], y: [0, 1, 0], origin: [0, 0, 0] }
export function local(f: Frame, p: Vec): Vec {
  const d = sub(p, f.origin)
  return [dot(d, f.x), dot(d, f.y), d[2]]
}
export function world(f: Frame, [x, y, z]: Vec): Vec {
  return add(add(f.origin, add(mul(f.x, x), mul(f.y, y))), [0, 0, z])
}
export function inFrame(f: Frame, solve: (p: Vec) => Vec) {
  return (p: Vec) => world(f, solve(local(f, p)))
}

export function halfFrame(m: Motion | undefined, eps: number): Frame {
  if (m?.kind !== 'hinge' || m.angleDeg !== 180 || !m.creases.length)
    fail('E_SUBSET', 'Start with a valley fold through the centre.')
  const x = unit(sub(m.axisMm[0], m.axisMm[1]))
  const y = cross([0, 0, 1], x)
  if (Math.abs(dot(y, m.axisMm[0])) > eps)
    fail('E_SUBSET', 'The pocket spine must cross the centre.')
  return { x, y, origin: [0, 0, 0] }
}
export function reach(f: Frame, size: number) {
  return size / 2 / Math.max(Math.abs(f.x[0]), Math.abs(f.x[1]))
}
export function validFrame(f: Frame, size: number) {
  const planar = (v: Vec) =>
    Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) && v[2] === 0
  return (
    !!f &&
    planar(f.x) &&
    planar(f.y) &&
    planar(f.origin) &&
    Math.abs(norm(f.x) - 1) < 1e-10 &&
    Math.abs(norm(f.y) - 1) < 1e-10 &&
    Math.abs(dot(f.x, f.y)) < 1e-10 &&
    Math.abs(dot(f.origin, f.y)) < size * 1e-10 &&
    dot(f.origin, f.x) >= 0 &&
    norm(f.origin) < reach(f, size)
  )
}

export interface Sink {
  kind: 'coupled'
  joint: 'sink'
  frame: Frame
  depth: number
}

/** A closed quarter-sheet point has two double walls. Open the outer
 * spine, turn the enclosed corner between the walls and close them.
 * The shared corner of all four quadrants remains a single vertex. */
export function sinkPose(m: Sink, t: number) {
  const solve = reverse(t, 90, false)
  return (p: Vec): Vec => {
    const [x, y] = local(m.frame, p)
    const [u, v, z] = solve([m.depth - Math.abs(x), y, 0])
    return world(m.frame, [m.depth - u, v, z])
  }
}
