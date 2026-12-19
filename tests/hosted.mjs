import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
try {
  const page = await browser.newPage()
  const models = JSON.parse(await readFile('dist/viewer/models.json', 'utf8'))
  const half = models.find((item) => item.file === 'half')
  const url = 'https://viewer.test/index.html'
  await page.route(url, (route) => route.fulfill({ path: 'dist/viewer/index.html' }))
  let release
  const delay = new Promise((resolve) => {
    release = resolve
  })
  await page.route('**/models.json', async (route) => {
    await delay
    await route.fulfill({ json: [half] })
  })
  await page.goto(url)
  // The embedded model should be usable while the catalogue is still pending.
  await page.waitForSelector('#status[aria-busy]', { state: 'detached', timeout: 3500 })
  assert.equal(await page.textContent('#name'), models[0].title)
  const aborted = page.waitForEvent('requestfailed', (req) => req.url().endsWith('/models.json'))
  await page.click('#browse')
  await aborted
  release()
  assert.equal(await page.textContent('#name'), models[0].title)
  await page.reload()
  await page.waitForFunction(
    (title) => document.querySelector('#name').textContent === title,
    half.title,
  )
  assert.equal(await page.locator('#example option').count(), 1)
  assert.equal(await page.inputValue('#time'), '1')
  console.log('PASS: hosted startup, cancellation and updated catalogue.')
} finally {
  await browser.close()
}
