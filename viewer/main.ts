import { library, camera, usesDiamond } from './library.js'
import type { Example } from './library.js'
import { timeline, metrics } from './timeline.js'
import type { Result } from './timeline.js'
import { render } from './render.js'
import { styles } from './styles.js'
import type { Style } from './styles.js'

declare const WORKER: string, EXAMPLES: Example[]
let examples = EXAMPLES
const $ = (id: string) => document.getElementById(id)!
const select = (id: string) => $(id) as HTMLSelectElement
const input = (id: string) => $(id) as HTMLInputElement
const canvas = document.querySelector<HTMLCanvasElement>('.stage canvas')!
const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }))
const style = select('style')
const spacing = input('spacing')
const thickness = input('thickness')
style.replaceChildren(...Object.entries(styles).map(([value, label]) => new Option(label, value)))
let local = ''
let current = '0'
let diamond = false
let request = 0
let worker: Worker,
  lesson: ReturnType<typeof timeline>,
  result: Result,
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
  const index = Math.min(Math.floor(position), lesson.steps.length - 1)
  return { index, step: lesson.steps[index] }
}
function draw() {
  if (!lesson) return
  const { index, step } = frame()
  const u = position - index
  const state = step.frame(u * u * (3 - 2 * u))
  const count = lesson.steps.length
  const finished = position >= count
  $('count').textContent = finished
    ? 'Finished model · ' + count + ' steps'
    : 'Step ' + (index + 1) + ' of ' + count
  const guides = input('guides').checked
  if (guides && state.t < 1 && state.op?.kind === 'hinge') {
    const angle = state.op.angleDeg
    const action = angle > 0 ? 'Valley' : 'Mountain'
    $('count').textContent += ' · ' + action + ' ' + Math.abs(angle) + '°'
  }
  $('text').textContent = finished ? 'Play from the beginning or choose a folding step.' : step.text
  select('step').value = String(index)
  input('time').value = String(position)
  $('progress').textContent = Math.round((position / count) * 100) + '%'
  const ranks = [...new Set(state.ranks)].sort((a, b) => b - a)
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
  style.disabled = map
  thickness.disabled = spacing.disabled = map || !!state.byFace
  render(canvas, state, {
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
    guides,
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
  position = Math.max(0, Math.min(p, lesson.steps.length))
  draw()
}
function tick(now: number) {
  if (!playing) return
  const { step } = frame()
  const delta = Math.max(0, Math.min(now - last, 100))
  last = now
  position += (delta * Number(select('speed').value)) / step.duration
  if (position >= lesson.steps.length) {
    seek(lesson.steps.length)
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
        : examples[Number(example)].source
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
    result = data
    lesson = timeline(data)
    document.body.classList.toggle('assembly', 'placed' in data)
    const steps = lesson.steps
    $('name').textContent = lesson.title
    select('step').replaceChildren(...steps.map((s, i) => new Option(s.title, String(i))))
    input('time').max = String(steps.length)
    input('inside').value = lesson.paper.inside
    input('outside').value = lesson.paper.outside
    select('layer').value = ''
    $('metrics').textContent = metrics(data)
    message(
      matchMedia('(pointer: coarse)').matches
        ? 'Drag · Pinch to zoom'
        : 'Drag to orbit · Scroll to zoom',
    )
    map = false
    zoom = 1
    const entry = examples[Number(example)]
    diamond = entry ? !!entry.diamond : !('placed' in data) && usesDiamond(examples, data.lesson)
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
  if (result)
    save(
      result.lesson,
      'placed' in result
        ? 'lesson.assembly.json'
        : result.lesson.format === 'fold-spec'
          ? 'lesson.fold.json'
          : 'lesson.engine.json',
    )
}
$('report').onclick = () => {
  if (result) save(result.report, 'lesson.report.json')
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
  if (position >= lesson.steps.length) {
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
for (const name of ['outside', 'inside', 'wire', 'guides', 'creases', 'layer'])
  $(name).oninput = draw
for (const target of [input('time'), thickness, spacing]) {
  target.onpointerdown = (e) => {
    target.setPointerCapture(e.pointerId)
    dragging = true
  }
  target.onlostpointercapture = () => {
    dragging = false
    draw()
  }
}
const pointers = new Map<number, [number, number]>()
function changeZoom(factor: number) {
  zoom = Math.max(0.35, Math.min(5, zoom * factor))
  draw()
}
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId, [e.clientX, e.clientY])
  dragging = true
}
canvas.onpointermove = (e) => {
  const old = pointers.get(e.pointerId)
  if (!old) return
  const next: [number, number] = [e.clientX, e.clientY]
  const other = [...pointers.entries()].find(([id]) => id !== e.pointerId)?.[1]
  pointers.set(e.pointerId, next)
  if (other) {
    const previous = Math.hypot(old[0] - other[0], old[1] - other[1])
    const distance = Math.hypot(next[0] - other[0], next[1] - other[1])
    if (previous > 0) changeZoom(distance / previous)
  } else if (!map) {
    yaw += (next[0] - old[0]) * 0.012
    pitch += (next[1] - old[1]) * 0.012
    draw()
  }
}
canvas.onlostpointercapture = (e) => {
  pointers.delete(e.pointerId)
  dragging = pointers.size > 0
  draw()
}
canvas.onwheel = (e) => {
  e.preventDefault()
  changeZoom(Math.exp(-e.deltaY * 0.001))
}
$('zoomIn').onclick = () => changeZoom(1.2)
$('zoomOut').onclick = () => changeZoom(1 / 1.2)
new ResizeObserver(draw).observe(canvas)
// The hosted app reads the generated static catalogue. Opening index.html
// directly retains the complete bundled catalogue and never makes a request.
async function initialise() {
  const browseButton = $('browse') as HTMLButtonElement
  browseButton.disabled = true
  if (location.protocol === 'https:' || location.protocol === 'http:') {
    try {
      const response = await fetch('./models.json', {
        cache: 'no-cache',
        signal: AbortSignal.timeout(4000),
      })
      if (!response.ok) throw Error('Catalogue unavailable.')
      const data: unknown = await response.json()
      if (
        !Array.isArray(data) ||
        !data.length ||
        !data.every(
          (item) =>
            item &&
            ['file', 'group', 'title', 'source'].every((key) => typeof item[key] === 'string'),
        )
      )
        throw Error('Invalid catalogue.')
      examples = data as Example[]
    } catch {
      // The same build includes a complete offline snapshot.
      examples = EXAMPLES
    }
  }
  $('libraryCount').textContent = examples.length + (examples.length === 1 ? ' lesson' : ' lessons')
  const browse = library(examples, url, (index) => load(index, undefined, true))
  browseButton.onclick = () => {
    pause()
    draw()
    browse(result, current)
  }
  select('example').replaceChildren(...examples.map((s, i) => new Option(s.title, String(i))))
  $('example').onchange = () => load(select('example').value)
  $('load').onchange = () => {
    const file = input('load').files?.[0]
    input('load').value = ''
    if (file) load('local', file)
  }
  browseButton.disabled = false
  if (examples.length) load('0', undefined, true)
  else message('No models found in examples.', true)
}
void initialise()
