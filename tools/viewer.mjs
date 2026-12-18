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
const html = readFileSync('viewer/index.html', 'utf8').replace('/*BUNDLE*/', () =>
  script.replaceAll('</script', '<\\/script'),
)
const models = JSON.stringify(examples)
for (const directory of ['dist/viewer', 'site']) {
  // Keep the old standalone path for existing users. dist/viewer is the
  // deployable static distribution, separate from the engine's compiled JS.
  mkdirSync(directory, { recursive: true })
  writeFileSync(directory + '/index.html', html)
  writeFileSync(directory + '/models.json', models)
}
console.log('Static viewer ready: dist/viewer/index.html')
