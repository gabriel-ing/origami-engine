import { gzipSync } from 'node:zlib'
import { openDocument } from '../dist/saved.js'
import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { catalogue, coverKey } from './catalogue.mjs'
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
const covers = JSON.parse(readFileSync('viewer/covers.json', 'utf8'))
const examples = catalogue().map((item) => {
  const key = coverKey(item)
  if (!covers[key]) console.warn('Missing thumbnail for ' + item.title + '. Run npm run covers.')
  return { ...item, coverKey: key }
})
// Only trust the exact first source compiled by this build. Hosted edits
// and user files still go through the runtime validator.
const opening = examples.length
  ? gzipSync(JSON.stringify(openDocument(examples[0].source))).toString('base64')
  : ''
const script = await bundle('viewer/main.ts', {
  OPENING: JSON.stringify(opening),
  WORKER: JSON.stringify(await bundle('dist/worker.js')),
  EXAMPLES: JSON.stringify(examples),
  COVERS: JSON.stringify(covers),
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
