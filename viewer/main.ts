import { library, camera, usesDiamond } from './library.js'
import type { Example } from './library.js'
import { timeline, metrics } from './timeline.js'
import type { Result } from './timeline.js'
import { render } from './render.js'
import { styles } from './styles.js'
import type { Style } from './styles.js'

declare const OPENING: string, WORKER: string, EXAMPLES: Example[]
let examples = EXAMPLES
const $ = (id: string) => document.getElementById(id)!
const button = (id: string) => $(id) as HTMLButtonElement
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
let playbackFrame = 0
let inputFrame = 0
let zoomTimer = 0

// Accumulate input changes, then rasterise once at the next display refresh.
// A running playback loop already has a frame scheduled.
function scheduleDraw() {
  if (!playing && !inputFrame) inputFrame = requestAnimationFrame(draw)
}

function label(id: string, value: string) {
  const element = $(id)
  if (element.textContent !== value) element.textContent = value
}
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
  cancelAnimationFrame(inputFrame)
  inputFrame = 0
  if (!lesson) return
  const { index, step } = frame()
  const u = position - index
  const state = step.frame(u * u * (3 - 2 * u))
  const count = lesson.steps.length
  const finished = position >= count
  let counter = finished
    ? count + (count === 1 ? ' step complete' : ' steps complete')
    : 'Step ' + (index + 1) + ' of ' + count
  const guides = input('guides').checked
  if (guides && state.t < 1 && state.op?.kind === 'hinge') {
    const angle = state.op.angleDeg
    const action = angle > 0 ? 'Valley' : 'Mountain'
    counter += ' · ' + action + ' ' + Math.abs(angle) + '°'
  }
  label('count', counter)
  label('text', finished ? 'Play from the beginning or choose a folding step.' : step.text)
  const selected = String(finished ? count : index)
  if (select('step').value !== selected) select('step').value = selected
  input('time').value = String(position)
  if (input('time').getAttribute('aria-valuetext') !== counter)
    input('time').setAttribute('aria-valuetext', counter)
  label('progress', Math.round((position / count) * 100) + '%')
  button('prev').disabled = position <= 0
  button('next').disabled = finished
  $('uv').setAttribute('aria-pressed', String(map))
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
    fast: playing || dragging || !!zoomTimer,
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
  cancelAnimationFrame(playbackFrame)
  playing = false
  $('play').classList.remove('playing')
  label('play', 'Play')
}
function seek(p: number) {
  if (!lesson) return
  pause()
  fit = false
  position = Math.max(0, Math.min(p, lesson.steps.length))
  if (dragging) scheduleDraw()
  else draw()
}
function tick(now: number) {
  if (!playing) return
  const { step } = frame()
  const delta = Math.max(0, Math.min(now - last, 100))
  last = now
  const elapsed = delta * Number(select('speed').value)
  const next = Math.floor(position) + 1
  const remaining = (next - position) * step.duration
  // Carry time across the boundary in milliseconds. Adjacent steps can
  // have different durations. The capped delta is shorter than any step.
  if (elapsed >= remaining && next < lesson.steps.length)
    position = next + (elapsed - remaining) / lesson.steps[next].duration
  else position += elapsed / step.duration
  if (position >= lesson.steps.length) {
    seek(lesson.steps.length)
    return
  }
  draw()
  playbackFrame = requestAnimationFrame(tick)
}
async function load(example: string, file?: File, preview = false) {
  const id = ++request
  if (playing) {
    pause()
    scheduleDraw()
  }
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
  function install(data: Result) {
    if (id !== request) return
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
    select('step').replaceChildren(
      ...steps.map((s, i) => new Option(i + 1 + '. ' + s.title, String(i))),
      new Option('Finished model', String(steps.length)),
    )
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
  if (
    example !== 'local' &&
    source === EXAMPLES[0]?.source &&
    typeof DecompressionStream !== 'undefined'
  ) {
    let decoded: Result | undefined
    try {
      const bytes = Uint8Array.from(atob(OPENING), (c) => c.charCodeAt(0))
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
      decoded = await new Response(stream).json()
    } catch {
      // Fall back to the normal worker if decoding is unavailable.
    }
    if (id !== request) return
    if (decoded) return install(decoded)
  }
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
    install(data)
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
  $('play').classList.add('playing')
  $('play').textContent = 'Pause'
  playbackFrame = requestAnimationFrame(tick)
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
  if (dragging) scheduleDraw()
  else draw()
}
thickness.oninput = () => {
  $('edgeWidth').textContent = thickness.value + ' px'
  if (dragging) scheduleDraw()
  else draw()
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
  if (dragging || zoomTimer) scheduleDraw()
  else draw()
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
    scheduleDraw()
  }
}
canvas.onlostpointercapture = (e) => {
  pointers.delete(e.pointerId)
  dragging = pointers.size > 0
  draw()
}
canvas.onkeydown = (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey) return
  switch (event.key) {
    case '+':
    case '=':
      changeZoom(1.2)
      break
    case '-':
      changeZoom(1 / 1.2)
      break
    case 'ArrowLeft':
      if (!map) yaw -= 0.15
      break
    case 'ArrowRight':
      if (!map) yaw += 0.15
      break
    case 'ArrowUp':
      if (!map) pitch -= 0.15
      break
    case 'ArrowDown':
      if (!map) pitch += 0.15
      break
    default:
      return
  }
  event.preventDefault()
  if (event.key.startsWith('Arrow')) scheduleDraw()
}
canvas.onwheel = (e) => {
  e.preventDefault()
  clearTimeout(zoomTimer)
  zoomTimer = window.setTimeout(() => {
    zoomTimer = 0
    scheduleDraw()
  }, 120)
  const unit =
    e.deltaMode === WheelEvent.DOM_DELTA_LINE
      ? 16
      : e.deltaMode === WheelEvent.DOM_DELTA_PAGE
        ? canvas.clientHeight
        : 1
  changeZoom(Math.exp(-e.deltaY * unit * 0.001))
}
$('zoomIn').onclick = () => changeZoom(1.2)
$('zoomOut').onclick = () => changeZoom(1 / 1.2)
new ResizeObserver(draw).observe(canvas)
function initialise() {
  const browseButton = $('browse') as HTMLButtonElement
  $('collections').replaceChildren()
  $('cards').replaceChildren()
  $('libraryCount').textContent = examples.length + (examples.length === 1 ? ' lesson' : ' lessons')
  const browse = library(examples, (index) => load(index, undefined, true))
  browseButton.onclick = () => {
    if (playing) {
      pause()
      draw()
    }
    browse(current)
  }
  select('example').replaceChildren(...examples.map((s, i) => new Option(s.title, String(i))))
  $('example').onchange = () => load(select('example').value)
  $('load').onchange = () => {
    const file = input('load').files?.[0]
    input('load').value = ''
    if (file) load('local', file)
  }
  if (examples.length) load('0', undefined, true)
  else message('No models found in examples.', true)
}

// Show the embedded library immediately. A late deployment refresh must
// never reset playback, replace a chosen model or interrupt an open dialog.
async function refreshCatalogue() {
  const controller = new AbortController()
  const stop = () => controller.abort()
  const events = ['pointerdown', 'keydown', 'wheel', 'click', 'change', 'input']
  for (const type of events)
    document.addEventListener(type, stop, { signal: controller.signal, capture: true })
  const timeout = setTimeout(stop, 4000)
  try {
    const response = await fetch('./models.json', { cache: 'no-cache', signal: controller.signal })
    if (!response.ok) return
    const data: unknown = await response.json()
    if (
      controller.signal.aborted ||
      request !== 1 ||
      !Array.isArray(data) ||
      !data.length ||
      !data.every(
        (item) =>
          item &&
          ['file', 'group', 'title', 'source'].every((key) => typeof item[key] === 'string'),
      ) ||
      JSON.stringify(data) === JSON.stringify(EXAMPLES)
    )
      return
    examples = data
    initialise()
  } catch {
    // Offline or already interacting with the embedded catalogue.
  } finally {
    clearTimeout(timeout)
    stop()
  }
}
initialise()
if (location.protocol === 'https:' || location.protocol === 'http:') void refreshCatalogue()
