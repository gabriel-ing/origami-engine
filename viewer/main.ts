import { sample } from '../dist/player.js'
import type { compile, Lesson } from '../dist/index.js'
import { render } from './render.js'

declare const WORKER: string, EXAMPLES: string[]
type Result = ReturnType<typeof compile>
const $ = (id: string) => document.getElementById(id)!
const select = (id: string) => $(id) as HTMLSelectElement
const input = (id: string) => $(id) as HTMLInputElement
const canvas = document.querySelector('canvas')!
const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }))
let local = ''
let worker: Worker,
  lesson: Lesson,
  report: Result['report'],
  playing = false,
  position = 0,
  last = 0
let fit = false,
  yaw = -0.35,
  pitch = 0.38,
  zoom = 1,
  map = false
function message(text: string, bad = false) {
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
  render(canvas, lesson, op, t, sample(lesson.geometry.meshes[0], op, t), {
    fit,
    fast: playing,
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
function load(source: string, preview = false) {
  pause()
  worker?.terminate()
  message('Compiling and checking motion…')
  worker = new Worker(url)
  worker.onerror = (e) => message(e.message, true)
  worker.onmessage = ({
    data,
  }: {
    data: Result & { error?: { code: string; message: string; path: string; suggestion: string } }
  }) => {
    if (data.error) {
      const e = data.error
      message([e.code, e.path, e.message, e.suggestion].join(' '), true)
      return
    }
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
      m.vertices.length + ' vertices · ' + m.faces.length + ' triangles',
      Object.values(report.samples).flat().length + ' sampled poses',
      'Max strain ' + report.metrics.strain.value.toExponential(2),
      'Max seam gap ' + report.metrics.seamMm.value.toExponential(2) + ' mm',
    ].join('\n')
    message('Drag to orbit · Scroll to zoom')
    map = false
    zoom = 1
    yaw = preview ? -0.48 : -0.35
    pitch = preview ? 0.75 : 0.38
    position = preview ? steps.length : 0
    fit = preview
    draw()
  }
  worker.postMessage({ id: 1, source })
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
for (const name of ['outside', 'inside', 'wire', 'creases', 'layer']) $(name).oninput = draw
canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId)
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
select('example').replaceChildren(
  ...EXAMPLES.map((s, i) => new Option(JSON.parse(s).title, String(i))),
)
$('example').onchange = () =>
  load(select('example').value === 'local' ? local : EXAMPLES[Number(select('example').value)])
$('load').onchange = async () => {
  const file = input('load').files?.[0]
  if (file) {
    try {
      const text = await file.text()
      const chooser = select('example')
      chooser.querySelector('[value=local]')?.remove()
      chooser.add(new Option(file.name, 'local'))
      chooser.value = 'local'
      local = text
      load(text)
    } catch (err) {
      message(String(err), true)
    }
    input('load').value = ''
  }
}
load(EXAMPLES[0], true)
