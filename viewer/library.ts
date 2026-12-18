import { timeline } from './timeline.js'
import type { Result } from './timeline.js'
import type { Lesson } from '../dist/index.js'
import { render } from './render.js'

export interface Example {
  file: string
  group: string
  title: string
  level?: number
  diamond?: boolean
  source: string
}

export function camera(example?: Example) {
  switch (example?.file) {
    case 'hammerhead':
      return { yaw: 0.34, pitch: -0.96 }
    case 'crane':
      return { yaw: -0.48, pitch: 0.75 }
    case 'dragon':
    case 'phoenix':
      return { yaw: -0.39, pitch: 0.89 }
    case 'miura':
    case 'dense-miura':
      return { yaw: 0.28, pitch: 1 }
    case 'star':
      return { yaw: 0.06, pitch: -0.19 }
    default:
      return { yaw: -0.14, pitch: 0.24 }
  }
}

// Saved lessons omit viewer settings. Recognise the built-in diamond
// sequences by title and step IDs without changing the export format.
export function usesDiamond(examples: Example[], lesson: Lesson) {
  const steps = lesson.instructions.steps
  return examples.some((item) => {
    if (!item.diamond || item.title !== lesson.metadata.title.en) return false
    const src = JSON.parse(item.source)
    // Compound recipes insert child steps such as kite.first and right.open.
    const authored = steps.filter((step) => !step.id.includes('.'))
    return (
      authored.length === src.steps.length &&
      authored.every((step, i) => step.id === src.steps[i].id)
    )
  })
}

function cover(canvas: HTMLCanvasElement, example: Example, lesson: ReturnType<typeof timeline>) {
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
}

// Compile covers on demand in a separate worker. Changing tabs or closing
// the library cancels pending work without disturbing the active lesson.
export function library(examples: Example[], url: string, choose: (index: string) => void) {
  const dialog = document.querySelector<HTMLDialogElement>('#library')!
  const grid = document.getElementById('cards')!
  const groups = document.getElementById('collections')!
  const tabs = new Map<string, HTMLButtonElement>()
  const cards = new Map<Example, HTMLButtonElement>()
  let worker: Worker | undefined
  const collections = [...new Set(examples.map((item) => item.group))]
  const ordered = ['Models', 'Christmas', 'Advanced', 'Practice'].filter((name) =>
    collections.includes(name),
  )
  ordered.push(...collections.filter((name) => !ordered.includes(name)))
  let active = ordered[0] || 'Models'
  const stop = () => {
    worker?.terminate()
    worker = undefined
  }
  let current: Result | undefined
  let index: string
  function show(group: string) {
    stop()
    active = group
    for (const [name, button] of tabs) button.setAttribute('aria-pressed', String(name === group))
    const items = examples.filter((example) => example.group === group)
    grid.replaceChildren(...items.map((item) => cards.get(item)!))
    const queue = items
      .filter((item) => !cards.get(item)!.dataset.ready)
      .sort(
        (a, b) =>
          Number(['crane', 'dragon'].includes(a.file)) -
          Number(['crane', 'dragon'].includes(b.file)),
      )
    function paint(item: Example, result: Result) {
      const lesson = timeline(result)
      const card = cards.get(item)!
      cover(card.querySelector('canvas')!, item, lesson)
      const count = lesson.steps.length
      card.querySelector('small')!.textContent = count + (count === 1 ? ' step' : ' steps')
      card.dataset.ready = 'true'
    }
    function next() {
      const item = queue.shift()
      if (!item || !dialog.open) return stop()
      if (current && item === examples[Number(index)]) {
        paint(item, current)
        return next()
      }
      worker ??= new Worker(url)
      worker.onmessage = ({ data, currentTarget }) => {
        if (currentTarget !== worker || !dialog.open) return
        if (data.lesson) paint(item, data)
        else cards.get(item)!.querySelector('small')!.textContent = 'Preview unavailable'
        next()
      }
      worker.postMessage({ id: examples.indexOf(item), source: item.source, action: 'open' })
    }
    next()
  }
  for (const group of ordered) {
    const tab = document.createElement('button')
    tab.textContent = group
    tab.onclick = () => show(group)
    tabs.set(group, tab)
    groups.append(tab)
  }
  examples.forEach((item, i) => {
    const card = document.createElement('button')
    const canvas = document.createElement('canvas')
    canvas.setAttribute('aria-hidden', 'true')
    const title = document.createElement('strong')
    title.textContent = item.title
    const count = document.createElement('small')
    count.textContent = 'Loading…'
    if (item.level) {
      const level = document.createElement('span')
      level.textContent = 'Level ' + item.level
      card.append(level)
    }
    card.append(canvas, title, count)
    card.onclick = () => {
      dialog.close()
      choose(String(i))
    }
    cards.set(item, card)
  })
  document.getElementById('closeLibrary')!.onclick = () => dialog.close()
  dialog.onclose = () => {
    stop()
    current = undefined
  }
  return (lesson: Result | undefined, selected: string) => {
    current = lesson
    index = selected
    dialog.showModal()
    show(active)
  }
}
