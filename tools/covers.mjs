// Run only when updating the library artwork. Ordinary builds need no browser.
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
import { catalogue, coverKey } from './catalogue.mjs'

const bundle = await build({
  entryPoints: ['viewer/cover.ts'],
  bundle: true,
  globalName: 'artwork',
  write: false,
})
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
try {
  const page = await browser.newPage({ offline: true })
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  const covers = {}
  for (const item of catalogue()) {
    console.log('Capturing', item.title)
    covers[coverKey(item)] = await page.evaluate((item) => artwork.capture(item), item)
  }
  writeFileSync('viewer/covers.json', JSON.stringify(covers, null, 2) + '\n')
} finally {
  await browser.close()
}
