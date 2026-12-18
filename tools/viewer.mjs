import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { catalogue } from './catalogue.mjs'
const bundle = async (file, define = {}) =>
  (
    await build({
      entryPoints: [file],
      bundle: true,
      format: 'iife',
      write: false,
      minify: true,
      define,
    })
  ).outputFiles[0].text
const examples = catalogue()
const script = await bundle('viewer/main.ts', {
  WORKER: JSON.stringify(await bundle('dist/worker.js')),
  EXAMPLES: JSON.stringify(examples),
})
mkdirSync('site', { recursive: true })
writeFileSync('site/models.json', JSON.stringify(examples))
writeFileSync(
  'site/index.html',
  readFileSync('viewer/index.html', 'utf8').replace('/*BUNDLE*/', () =>
    script.replaceAll('</script', '<\\/script'),
  ),
)
