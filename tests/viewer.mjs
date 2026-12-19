// Run against the standalone file. No development server or network access.
import { checkHosted } from './hosted.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
try {
  await checkHosted(browser)
  const page = await browser.newPage({ offline: true, viewport: { width: 1024, height: 760 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) errors.push(req.url())
  })
  const ready = async () => {
    await page.waitForSelector('#status[aria-busy]', { state: 'detached' })
    assert.equal(await page.locator('#status.error').count(), 0, await page.textContent('#status'))
  }
  // Exercise real browser downloads once for each export control. The remaining
  // round trips capture the exact blob and filename at the download boundary:
  // rapid consecutive native downloads can be suppressed by Chromium.
  const nativeDownload = async (button) => {
    const [file] = await Promise.all([page.waitForEvent('download'), page.click(button)])
    const buffer = await readFile(await file.path())
    await file.delete()
    return { name: file.suggestedFilename(), mimeType: 'application/json', buffer }
  }
  const download = async (button) => {
    const file = await page.evaluate(async (selector) => {
      const click = HTMLAnchorElement.prototype.click
      let pending
      HTMLAnchorElement.prototype.click = function () {
        if (!this.download || !this.href.startsWith('blob:')) return click.call(this)
        const name = this.download
        pending = fetch(this.href)
          .then((response) => response.arrayBuffer())
          .then((bytes) => ({ name, bytes: Array.from(new Uint8Array(bytes)) }))
      }
      try {
        document.querySelector(selector).click()
        if (!pending) throw Error('No export requested by ' + selector)
        return await pending
      } finally {
        HTMLAnchorElement.prototype.click = click
      }
    }, button)
    return { name: file.name, mimeType: 'application/json', buffer: Buffer.from(file.bytes) }
  }
  const open = async (file) => {
    await page.setInputFiles('#load', file)
    await ready()
  }
  const canvas = () => page.locator('.stage canvas').evaluate((c) => c.toDataURL())
  const snapshot = async () => ({
    title: await page.textContent('#name'),
    selection: await page.textContent('#example option:checked'),
    steps: await page.locator('#step option:not(:last-child)').allTextContents(),
    time: await page.inputValue('#time'),
    text: await page.textContent('#text'),
    metrics: await page.textContent('#metrics'),
    image: await canvas(),
  })
  const builtModels = JSON.parse(await readFile('dist/viewer/models.json', 'utf8'))
  await page.goto(new URL('../dist/viewer/index.html', import.meta.url).href)
  await ready()
  await page.locator('#inspector summary').click()
  await page.locator('#files summary').click()
  assert.equal(await page.evaluate(() => navigator.onLine), false)
  assert.equal(await page.locator('#step option:not(:last-child)').count(), 32)
  assert.equal(await page.locator('#example option').count(), builtModels.length)
  assert.equal(await page.inputValue('#step'), '32')
  assert.ok(await page.isDisabled('#next'))
  assert.equal(await page.locator('#time').getAttribute('aria-valuetext'), '32 steps complete')
  // Changing style redraws the current pose and leaves the camera and timeline alone.
  assert.equal(await page.inputValue('#style'), 'paper')
  const initial = await canvas()
  // A wheel burst updates the camera immediately but only paints once
  // at the next refresh, then settles back to the full-size buffer.
  const stage = page.locator('.stage canvas')
  const [paints, fullWidth] = await stage.evaluate(async (c) => {
    const ctx = c.getContext('2d')
    const put = ctx.putImageData
    const width = c.width
    let count = 0
    ctx.putImageData = function (...args) {
      count++
      return put.apply(this, args)
    }
    try {
      for (let i = 0; i < 10; i++) c.dispatchEvent(new WheelEvent('wheel', { deltaY: -10 }))
      await new Promise(requestAnimationFrame)
      return [count, width]
    } finally {
      ctx.putImageData = put
    }
  })
  assert.equal(paints, 1)
  await page.waitForFunction((w) => document.querySelector('.stage canvas').width === w, fullWidth)
  assert.ok((await canvas()) !== initial)
  await page.click('#reset')
  assert.ok((await canvas()) === initial)
  await stage.press('ArrowRight')
  await page.evaluate(() => new Promise(requestAnimationFrame))
  assert.ok((await canvas()) !== initial)
  await stage.press('ArrowLeft')
  await page.evaluate(() => new Promise(requestAnimationFrame))
  assert.ok((await canvas()) === initial)
  await page.click('#browse')
  assert.equal(await page.textContent('#cards [aria-current=true] strong'), builtModels[0].title)
  await page.keyboard.press('Escape')
  const spacing = page.locator('#spacing')
  assert.equal(await spacing.inputValue(), '35')
  await spacing.press('Home')
  assert.equal(await page.textContent('#gapWidth'), '0%')
  assert.ok((await canvas()) !== initial)
  await spacing.fill('35')
  assert.ok((await canvas()) === initial)
  assert.equal(await page.inputValue('#thickness'), '2')
  const thickness = page.locator('#thickness')
  await thickness.press('Home')
  assert.equal(await page.textContent('#edgeWidth'), '0 px')
  assert.ok((await canvas()) !== initial)
  await thickness.fill('2')
  assert.ok((await canvas()) === initial)
  const images = new Set([initial])
  for (const style of ['matte', 'foil', 'ink', 'original']) {
    await page.selectOption('#style', style)
    assert.equal(await page.inputValue('#time'), '32')
    images.add(await canvas())
  }
  assert.equal(images.size, 5)
  await page.selectOption('#style', 'paper')
  assert.ok((await canvas()) === initial)
  await page.click('#uv')
  assert.ok(await page.isDisabled('#style'))
  assert.ok(await page.isDisabled('#thickness'))
  assert.ok(await spacing.isDisabled())
  await page.click('#uv')
  assert.ok(await page.isEnabled('#style'))
  assert.ok(await page.isEnabled('#thickness'))
  assert.ok(await spacing.isEnabled())
  assert.ok((await canvas()) === initial)
  const crane = await nativeDownload('#save')
  const nativeReport = await nativeDownload('#report')
  assert.equal(nativeReport.name, 'lesson.report.json')
  assert.deepEqual(nativeReport.buffer, (await download('#report')).buffer)
  assert.deepEqual(crane.buffer, (await download('#save')).buffer)
  assert.equal(crane.name, 'lesson.engine.json')
  await thickness.fill('3.5')
  await spacing.fill('65')
  await page.selectOption('#style', 'foil')
  await page.selectOption('#example', { label: 'Paper heart' })
  await ready()
  assert.equal(await page.locator('#step option:not(:last-child)').count(), 12)
  await page.locator('#time').press('End')
  const finishedHeart = await canvas()
  const heart = await download('#save')
  assert.equal(heart.name, 'lesson.fold.json')
  await open(heart)
  assert.equal(await page.textContent('#name'), 'Paper heart')
  assert.equal(await page.inputValue('#style'), 'foil')
  assert.equal(await thickness.inputValue(), '3.5')
  assert.ok((await canvas()) !== finishedHeart)
  await page.locator('#time').press('End')
  assert.ok((await canvas()) === finishedHeart)
  await page.selectOption('#example', { label: 'Butterfly' })
  await ready()
  await page.locator('#time').press('End')
  const butterfly = await download('#save')
  assert.equal(butterfly.name, 'lesson.fold.json')
  assert.deepEqual(
    JSON.parse(butterfly.buffer)
      .geometry.operations.slice(-2)
      .map((op) => op.angleDeg),
    [161, 153],
  )
  await open('examples/diagonals.instructions.json')
  const diagonals = await download('#save')
  assert.equal(diagonals.name, 'lesson.fold.json')
  assert.deepEqual(
    JSON.parse(diagonals.buffer),
    JSON.parse(await readFile('examples/diagonals.fold.json')),
  )

  for (const file of [crane, butterfly, diagonals]) {
    await open(file)
    const doc = JSON.parse(file.buffer)
    assert.equal(await page.textContent('#name'), doc.metadata.title.en)
    assert.equal(await page.textContent('#example option:checked'), file.name)
    assert.equal(
      await page.locator('#step option:not(:last-child)').count(),
      doc.instructions.steps.length,
    )
    assert.equal(await page.inputValue('#time'), '0')
    const first = await canvas()
    await page.locator('#time').press('End')
    assert.equal(await page.textContent('#progress'), '100%')
    assert.ok((await canvas()) !== first)
    await page.locator('#time').press('Home')
    assert.ok((await canvas()) === first)
    assert.deepEqual((await download('#save')).buffer, file.buffer)
    const report = JSON.parse((await download('#report')).buffer)
    assert.equal(report.kind, 'replay')
    assert.equal(Object.keys(report.samples).length, doc.geometry.operations.length)
  }

  await page.click('#next')
  const before = await snapshot()
  assert.equal(before.time, '1')
  const badJoint = JSON.parse(crane.buffer)
  badJoint.geometry.operations.at(-1).sides.pop()
  const broken = JSON.parse(diagonals.buffer)
  broken.geometry.meshes[0].faces[0].vertices[0] = 9999
  const report = await download('#report')
  for (const contents of [
    '{',
    '{"format":"fold-instructions"}',
    JSON.stringify(broken),
    JSON.stringify(badJoint),
    report.buffer,
  ]) {
    await page.setInputFiles('#load', {
      name: 'broken.json',
      mimeType: 'application/json',
      buffer: Buffer.from(contents),
    })
    await page.waitForSelector('#status.error')
    assert.match(await page.textContent('#status'), /^E_(SCHEMA|LESSON)/)
    assert.deepEqual(await snapshot(), before)
    assert.deepEqual((await download('#save')).buffer, diagonals.buffer)
    assert.deepEqual((await download('#report')).buffer, report.buffer)
  }
  // Stop and restart before the next animation frame. Only the newest
  // loop may remain scheduled.
  assert.equal(
    await page.evaluate(() => {
      const request = window.requestAnimationFrame
      const cancel = window.cancelAnimationFrame
      const pending = new Set()
      window.requestAnimationFrame = (fn) => {
        const id = request(fn)
        pending.add(id)
        return id
      }
      window.cancelAnimationFrame = (id) => {
        pending.delete(id)
        cancel(id)
      }
      try {
        const play = document.querySelector('#play')
        play.click()
        play.click()
        play.click()
        return pending.size
      } finally {
        window.requestAnimationFrame = request
        window.cancelAnimationFrame = cancel
      }
    }),
    1,
  )
  await page.selectOption('#style', 'matte')
  assert.equal(await page.textContent('#play'), 'Pause')
  await page.waitForFunction(() => document.querySelector('#time').valueAsNumber > 1)
  await page.click('#play')
  await page.selectOption('#example', { label: 'Half fold' })
  await ready()
  await page.selectOption('#example', 'local')
  await ready()
  assert.deepEqual((await download('#save')).buffer, diagonals.buffer)
  // Hold an older file read open until a newer selection has succeeded.
  await page.evaluate(() => {
    const read = File.prototype.text
    File.prototype.text = function () {
      File.prototype.text = read
      return new Promise((resolve) => {
        window.finishRead = async () => resolve(await read.call(this))
      })
    }
  })
  await page.setInputFiles('#load', 'examples/dog.instructions.json')
  await open('examples/half.instructions.json')
  await page.evaluate(() => window.finishRead())
  await ready()
  assert.equal(await page.textContent('#name'), 'Half fold')
  assert.equal(await page.textContent('#example option:checked'), 'half.instructions.json')
  // Measure the actual separation of the two faces, independent of rims,
  // shadows or colour. The unfolded sheet must stay exactly where it was.
  await thickness.fill('0')
  await page.click('#tilt')
  const sheet = await canvas()
  assert.match(await page.textContent('#count'), /(?:Valley|Mountain) 180°/)
  await page.uncheck('#guides')
  assert.doesNotMatch(await page.textContent('#count'), /180°/)
  assert.ok((await canvas()) !== sheet)
  await page.check('#guides')
  assert.ok((await canvas()) === sheet)
  await page.click('#uv')
  assert.equal(await page.getAttribute('#uv', 'aria-pressed'), 'true')
  const guidedMap = await canvas()
  await page.uncheck('#guides')
  assert.ok((await canvas()) !== guidedMap)
  await page.check('#guides')
  await page.click('#uv')
  await page.click('#tilt')
  await spacing.press('Home')
  assert.ok((await canvas()) === sheet)
  await page.locator('#time').press('End')
  await page.click('#tilt')
  const saved = await download('#save')
  const centreY = async (rank) => {
    await page.selectOption('#layer', rank)
    return page.locator('.stage canvas').evaluate((c) => {
      const { width, height } = c
      const { data } = c.getContext('2d').getImageData(0, 0, width, height)
      let sum = 0,
        count = 0
      for (let p = 0; p < width * height; p++) {
        if (!data[4 * p + 3]) continue
        sum += Math.floor(p / width)
        count++
      }
      return (sum / count) * (c.clientHeight / height)
    })
  }
  const gap = async () => (await centreY('1')) - (await centreY('0'))
  assert.ok(Math.abs(await gap()) < 0.1)
  await spacing.press('End')
  assert.ok((await gap()) > 12)
  await page.click('#flip')
  assert.ok((await gap()) > 12)
  await page.click('#top')
  assert.ok(Math.abs(await gap()) < 0.1)
  await page.selectOption('#layer', '')
  assert.deepEqual((await download('#save')).buffer, saved.buffer)
  for (const [label, steps] of [
    ['Hammerhead shark', 38],
    ['Seahorse', 21],
    ['Phoenix in flight', 41],
    ['Dense Miura tessellation', 45],
  ]) {
    await page.selectOption('#example', { label })
    await ready()
    assert.equal(await page.locator('#step option:not(:last-child)').count(), steps)
    const start = await canvas()
    await page.locator('#time').press('End')
    assert.notEqual(await canvas(), start)
    const file = await download('#save')
    assert.equal(file.name, 'lesson.engine.json')
    await open(file)
    await page.locator('#time').press('End')
    assert.equal(await page.textContent('#progress'), '100%')
  }
  // Browsing static snapshots must never compile lessons or change the current pose.
  const workers = []
  const trackWorker = (worker) => workers.push(worker)
  page.on('worker', trackWorker)
  const previous = await snapshot()
  await page.click('#browse')
  await page.locator('#collections button', { hasText: 'Christmas' }).click()
  const cards = page.locator('#cards button')
  assert.deepEqual(
    await page.locator('#cards span').allTextContents(),
    [1, 2, 3, 4, 5].map((n) => 'Level ' + n),
  )
  for (const group of [...new Set(builtModels.map((item) => item.group))]
    .filter((name) => name !== 'Christmas')
    .concat('Christmas')) {
    const count = builtModels.filter((item) => item.group === group).length
    await page.locator('#collections button', { hasText: group }).click()
    assert.equal(await cards.count(), count)
    const images = page.locator('#cards img')
    assert.equal(await images.count(), count)
    await images.evaluateAll((nodes) => Promise.all(nodes.map((image) => image.decode())))
    assert.ok(
      await images.evaluateAll((nodes) =>
        nodes.every(
          (image) => image.naturalWidth === 322 && image.src.startsWith('data:image/webp;base64,'),
        ),
      ),
    )
    const counts = await page.locator('#cards small').allTextContents()
    assert.ok(counts.every((text) => /^[1-9]\d* steps?$/.test(text)))
    if (group === 'Advanced') {
      assert.ok(counts.includes('38 steps'))
      assert.ok(counts.includes('21 steps'))
    }
  }
  page.off('worker', trackWorker)
  assert.equal(workers.length, 0)
  await page.keyboard.press('Escape')
  assert.deepEqual(await snapshot(), previous)
  // The compact portrait layout is designed for phones down to 320 CSS pixels.
  await page.locator('#inspector summary').click()
  await page.locator('#files summary').click()
  for (const [width, height] of [
    [320, 568],
    [360, 640],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => scrollTo(0, 0))
    const layout = await page.evaluate(() => ({
      noOverflow: document.documentElement.scrollWidth <= innerWidth,
      visiblePlayback:
        document.querySelector('#play').getBoundingClientRect().bottom <= innerHeight,
      visibleInstruction:
        document.querySelector('#count').getBoundingClientRect().top < innerHeight,
      stageHeight: document.querySelector('.stage').getBoundingClientRect().height,
    }))
    assert.ok(layout.noOverflow && layout.visiblePlayback && layout.visibleInstruction)
    assert.ok(layout.stageHeight >= 190)
  }
  await page.locator('#inspector summary').click()
  await page.locator('#files summary').click()
  await page.setViewportSize({ width: 340, height: 760 })
  for (const [i, steps] of [4, 5, 8, 10, 11].entries()) {
    await page.click('#browse')
    assert.ok(await page.locator('#library').evaluate((el) => el.scrollWidth <= el.clientWidth))
    const title = await cards.nth(i).locator('strong').textContent()
    await cards.nth(i).click()
    await ready()
    assert.equal(await page.textContent('#name'), title)
    assert.equal(await page.inputValue('#time'), String(steps))
    assert.equal(await spacing.inputValue(), '100')
  }
  await page.selectOption('#step', '10')
  assert.equal(await page.inputValue('#time'), '10')
  assert.ok(await page.isEnabled('#next'))
  await page.selectOption('#step', '11')
  assert.equal(await page.inputValue('#time'), '11')
  const tree = await download('#save')
  await page.click('#top')
  await page.click('#reset')
  const finishedTree = await canvas()
  await open(tree)
  await page.locator('#time').press('End')
  await page.click('#top')
  await page.click('#reset')
  assert.ok((await canvas()) === finishedTree)
  await page.selectOption('#example', { label: 'Pinwheel ornament' })
  await ready()
  assert.equal(await page.locator('#step option:not(:last-child)').count(), 8)
  assert.ok(await spacing.isHidden())
  assert.ok(await page.locator('#uv').isHidden())
  const firstUnit = await canvas()
  await page.locator('#time').press('End')
  const ornament = await canvas()
  assert.ok(ornament !== firstUnit)
  const assembly = await download('#save')
  assert.equal(assembly.name, 'lesson.assembly.json')
  assert.equal(JSON.parse(assembly.buffer).parts.length, 8)
  await open(assembly)
  assert.match(await page.textContent('#metrics'), /Rechecked saved assembly/)
  assert.ok((await canvas()) === firstUnit)
  await page.locator('#time').press('End')
  assert.ok((await canvas()) === ornament)
  assert.deepEqual((await download('#save')).buffer, assembly.buffer)
  await page.selectOption('#example', { label: 'Half fold' })
  await ready()
  assert.ok(await spacing.isEnabled())
  assert.ok(await page.locator('#uv').isVisible())
  assert.deepEqual(errors, [])
  console.log(
    'PASS: offline save, reopen, playback and recovery for single-sheet and assembly formats.',
  )
} finally {
  await browser.close()
}
