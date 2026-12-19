import type { Lesson } from '../dist/index.js'
declare const COVERS: Record<string, { image: string; steps: number }>

export interface Example {
  file: string
  group: string
  title: string
  level?: number
  diamond?: boolean
  source: string
  coverKey?: string
}

export function camera(example?: Example) {
  switch (example?.file) {
    case 'hammerhead':
      return { yaw: 0.34, pitch: -0.96 }
    case 'heron':
      return { yaw: 0.55, pitch: 0.55 }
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

export function library(examples: Example[], choose: (index: string) => void) {
  const dialog = document.querySelector<HTMLDialogElement>('#library')!
  const grid = document.getElementById('cards')!
  const groups = document.getElementById('collections')!
  const tabs = new Map<string, HTMLButtonElement>()
  const cards = new Map<Example, HTMLButtonElement>()
  const collections = [...new Set(examples.map((item) => item.group))]
  const ordered = ['Models', 'Christmas', 'Advanced', 'Practice'].filter((name) =>
    collections.includes(name),
  )
  ordered.push(...collections.filter((name) => !ordered.includes(name)))
  let active = ordered[0] || 'Models'
  function show(group: string) {
    active = group
    for (const [name, button] of tabs) button.setAttribute('aria-pressed', String(name === group))
    const items = examples.filter((example) => example.group === group)
    grid.replaceChildren(...items.map((item) => cards.get(item)!))
    dialog.scrollTop = 0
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
    const cover = item.coverKey && COVERS[item.coverKey]
    const preview = document.createElement('div')
    preview.className = 'cover'
    if (cover) {
      const image = document.createElement('img')
      image.alt = ''
      image.decoding = 'async'
      image.src = cover.image
      preview.append(image)
    }
    const title = document.createElement('strong')
    title.textContent = item.title
    const count = document.createElement('small')
    count.textContent = cover
      ? cover.steps + (cover.steps === 1 ? ' step' : ' steps')
      : 'Open lesson'
    if (item.level) {
      const level = document.createElement('span')
      level.textContent = 'Level ' + item.level
      card.append(level)
    }
    card.append(preview, title, count)
    card.onclick = () => {
      dialog.close()
      choose(String(i))
    }
    cards.set(item, card)
  })
  document.getElementById('closeLibrary')!.onclick = () => dialog.close()
  return (current: string) => {
    const selected = examples[Number(current)]
    for (const [item, card] of cards) {
      if (item === selected) card.setAttribute('aria-current', 'true')
      else card.removeAttribute('aria-current')
    }
    dialog.showModal()
    show(active)
  }
}
