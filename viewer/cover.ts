import { openDocument } from '../dist/saved.js'
import { timeline } from './timeline.js'
import { render } from './render.js'
import { camera } from './library.js'
import type { Example } from './library.js'

export function capture(example: Example) {
  const lesson = timeline(openDocument(example.source))
  const canvas = document.createElement('canvas')
  canvas.style.width = '161px'
  canvas.style.height = '140px'
  document.body.append(canvas)
  render(canvas, lesson.steps.at(-1)!.frame(1), {
    ...camera(example),
    diamond: example.diamond,
    fit: true,
    zoom: 1,
    fast: false,
    style: 'paper',
    spacing: 16,
    thickness: 1,
    wire: false,
    creases: true,
    map: false,
    layer: '',
    inside: lesson.paper.inside,
    outside: lesson.paper.outside,
  })
  const image = canvas.toDataURL('image/webp', 0.8)
  canvas.remove()
  return { image, steps: lesson.steps.length }
}
