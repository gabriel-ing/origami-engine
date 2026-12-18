import { library, camera, usesDiamond } from './library.js'
import type { Example } from './library.js'
import { sample } from '../dist/player.js'
import type { openDocument } from '../dist/saved.js'
import type { Lesson } from '../dist/index.js'
import { render } from './render.js'
import { styles } from './styles.js'
import type { Style } from './styles.js'

declare const WORKER: string, EXAMPLES: Example[]
type Result = ReturnType<typeof openDocument>
const $ = (id: string) => document.getElementById(id)!
const select = (id: string) => $(id) as HTMLSelectElement
const input = (id: string) => $(id) as HTMLInputElement
const canvas = document.querySelector<HTMLCanvasElement>('.stage canvas')!
const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }))
const style = select('style')
const spacing = input('spacing')
const thickness = input('thickness')
style.replaceChildren(...Object.entries(styles).map(([value, label]) => new Option(label, value)))
// Keep the spacing control in view with the model on narrow screens.
const narrow = matchMedia('(max-width: 780px)')
function placeSpacing() {
  if (narrow.matches) $('count').before($('spacingRow'))
  else style.parentElement!.after($('spacingRow'))
}
narrow.onchange = placeSpacing
placeSpacing()
let local = ''
let current = '0'
let diamond = false
let request = 0
let worker: Worker,
  lesson: Lesson,
  report: Result['report'],
  playing = false,
  position = 0,
  last = 0
let dragging = false
let fit = false,
  yaw = -0.35,
  pitch = 0.38,
  zoom = 1,
  map = false
function message(text: string, bad = false) {
  $('status').removeAttribute('aria-busy')
  $('status').textContent = text
  $('status').classList.toggle('error', bad)
}
function frame() {
  const steps = lesson.instructions.steps
  const index = Math.min(Math.floor(position), steps.length - 1)
  let i = index
  while (!steps[i].runs.length) i--
  const op = lesson.geometry.operations.find((o) => o.id === steps[i].runs[0].operation)!
  const u = i === index ? position - index : 1
  return { op, index, t: u * u * (3 - 2 * u), step: steps[index] }
}
function draw() {
  if (!lesson) return
  const { op, index, t, step } = frame()
  const count = lesson.instructions.steps.length
  $('count').textContent = 'Step ' + (index + 1) + ' of ' + count
  $('text').textContent = step.body.en
  select('step').value = String(index)
  input('time').value = String(position)
  $('progress').textContent = Math.round((position / count) * 100) + '%'
  const ranks = [...new Set((t === 1 ? op.endLayerHint : op.startLayerHint).ranks)].sort(
    (a, b) => b - a,
  )
  const layer = select('layer')
  if (layer.dataset.ranks !== ranks.join()) {
    const previous = layer.value
    layer.dataset.ranks = ranks.join()
    layer.replaceChildren(
      new Option('All layers', ''),
      ...ranks.map((r) => new Option(String(r), String(r))),
    )
    if (previous && ranks.includes(Number(previous))) layer.value = previous
  }
  style.disabled = thickness.disabled = spacing.disabled = map
  render(canvas, lesson, op, t, sample(lesson.geometry.meshes[0], op, t), {
    fit,
    diamond,
    style: style.value as Style,
    spacing: spacing.valueAsNumber,
    thickness: thickness.valueAsNumber,
    fast: playing || dragging,
    yaw,
    pitch,
    zoom,
    map,
    wire: input('wire').checked,
    creases: input('creases').checked,
    layer: layer.value,
    inside: input('inside').value,
    outside: input('outside').value,
  })
}
function pause() {
  playing = false
  $('play').textContent = 'Play'
}
function seek(p: number) {
  if (!lesson) return
  pause()
  fit = false
  position = Math.max(0, Math.min(p, lesson.instructions.steps.length))
  draw()
}
function tick(now: number) {
  if (!playing) return
  const { op, step } = frame()
  const delta = Math.max(0, Math.min(now - last, 100))
  last = now
  position += (delta * Number(select('speed').value)) / (step.runs.length ? op.durationMs : 2200)
  if (position >= lesson.instructions.steps.length) {
    seek(lesson.instructions.steps.length)
    return
  }
  draw()
  requestAnimationFrame(tick)
}
async function load(example: string, file?: File, preview = false) {
  const id = ++request
  pause()
  worker?.terminate()
  const chooser = select('example')
  chooser.value = current
  message('Loading and checking motion…')
  $('status').setAttribute('aria-busy', 'true')
  let source: string
  try {
    if (file && file.size > 12000000) throw Error('File exceeds 12 MB.')
    source = file
      ? await file.text()
      : example === 'local'
        ? local
        : EXAMPLES[Number(example)].source
  } catch (error) {
    if (id === request) message(String(error), true)
    return
  }
  if (id !== request) return
  worker = new Worker(url)
  worker.onerror = (e) => {
    if (id === request) message(e.message, true)
  }
  worker.onmessage = ({
    data,
  }: {
    data: Result | { error: { code: string; message: string; path?: string; suggestion?: string } }
  }) => {
    if (id !== request) return
    worker.terminate()
    if ('error' in data) {
      const e = data.error
      message([e.code, e.path, e.message, e.suggestion].filter(Boolean).join(' '), true)
      return
    }
    pause()
    if (file) {
      chooser.querySelector('[value=local]')?.remove()
      chooser.add(new Option(file.name, 'local'))
      local = source
    }
    current = example
    chooser.value = current
    lesson = data.lesson
    report = data.report
    const steps = lesson.instructions.steps
    $('name').textContent = lesson.metadata.title.en
    select('step').replaceChildren(
      ...steps.map((s, i) => new Option(i + 1 + '. ' + s.title.en, String(i))),
    )
    input('time').max = String(steps.length)
    input('inside').value = lesson.sheets[0].back.color
    input('outside').value = lesson.sheets[0].front.color
    select('layer').value = ''
    const m = lesson.geometry.meshes[0]
    $('metrics').textContent = [
      'kind' in report ? 'Rechecked saved lesson' : 'Compiled instructions',
      m.vertices.length + ' vertices · ' + m.faces.length + ' triangles',
      Object.values(report.samples).flat().length + ' sampled poses',
      'Max strain ' + report.metrics.strain.value.toExponential(2),
      'Max seam gap ' + report.metrics.seamMm.value.toExponential(2) + ' mm',
    ].join('\n')
    message('Drag to orbit · Scroll to zoom')
    map = false
    zoom = 1
    const entry = EXAMPLES[Number(example)]
    diamond = entry ? !!entry.diamond : usesDiamond(EXAMPLES, lesson)
    const angle = camera(entry)
    yaw = preview ? angle.yaw : -0.35
    pitch = preview ? angle.pitch : 0.38
    position = preview ? steps.length : 0
    fit = preview
    draw()
  }
  worker.postMessage({ id, source, action: 'open' })
}
function save(doc: unknown, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(doc)], { type: 'application/json' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
$('save').onclick = () => {
  if (lesson)
    save(lesson, lesson.format === 'fold-spec' ? 'lesson.fold.json' : 'lesson.engine.json')
}
$('report').onclick = () => {
  if (report) save(report, 'lesson.report.json')
}
$('prev').onclick = () => seek(Math.ceil(position) - 1)
$('next').onclick = () => seek(Math.floor(position) + 1)
$('play').onclick = () => {
  if (!lesson) return
  if (playing) {
    pause()
    draw()
    return
  }
  fit = false
  if (position >= lesson.instructions.steps.length) {
    position = 0
    pitch = 0.38
    yaw = -0.35
    zoom = 1
  }
  playing = true
  last = performance.now()
  $('play').textContent = 'Pause'
  requestAnimationFrame(tick)
}
$('top').onclick = () => {
  yaw = pitch = 0
  map = false
  draw()
}
$('tilt').onclick = () => {
  yaw = -0.12
  pitch = 1.35
  map = false
  fit = true
  zoom = 0.9
  draw()
}
$('flip').onclick = () => {
  yaw += Math.PI
  pitch = -pitch
  map = false
  draw()
}
$('reset').onclick = () => {
  fit = true
  zoom = 1
  map = false
  draw()
}
$('uv').onclick = () => {
  map = !map
  draw()
}
$('time').oninput = () => seek(input('time').valueAsNumber)
$('step').onchange = () => seek(Number(select('step').value))
style.onchange = draw
spacing.oninput = () => {
  $('gapWidth').textContent = spacing.value + '%'
  draw()
}
thickness.oninput = () => {
  $('edgeWidth').textContent = thickness.value + ' px'
  draw()
}
for (const name of ['outside', 'inside', 'wire', 'creases', 'layer']) $(name).oninput = draw
for (const target of [canvas, input('time'), thickness, spacing]) {
  target.onpointerdown = (e) => {
    target.setPointerCapture(e.pointerId)
    dragging = true
  }
  target.onlostpointercapture = () => {
    dragging = false
    draw()
  }
}
canvas.onpointermove = (e) => {
  if (!canvas.hasPointerCapture(e.pointerId) || map) return
  yaw += e.movementX * 0.012
  pitch += e.movementY * 0.012
  draw()
}
canvas.onwheel = (e) => {
  e.preventDefault()
  zoom = Math.max(0.35, Math.min(5, zoom * Math.exp(-e.deltaY * 0.001)))
  draw()
}
new ResizeObserver(draw).observe(canvas)
const browse = library(EXAMPLES, url, (index) => load(index, undefined, true))
$('browse').onclick = () => {
  pause()
  draw()
  browse(lesson, current)
}
select('example').replaceChildren(...EXAMPLES.map((s, i) => new Option(s.title, String(i))))
$('example').onchange = () => load(select('example').value)
$('load').onchange = () => {
  const file = input('load').files?.[0]
  input('load').value = ''
  if (file) load('local', file)
}
load('0', undefined, true)
