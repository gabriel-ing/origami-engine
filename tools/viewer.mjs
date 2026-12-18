import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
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
const examples = JSON.parse(readFileSync('examples/library.json', 'utf8')).map((entry) => {
  const source = readFileSync(
    'examples/' + entry.file + (entry.assembly ? '.assembly.json' : '.instructions.json'),
    'utf8',
  )
  return { ...entry, source, title: JSON.parse(source).title }
})
const script = await bundle('viewer/main.ts', {
  WORKER: JSON.stringify(await bundle('dist/worker.js')),
  EXAMPLES: JSON.stringify(examples),
})
mkdirSync('site', { recursive: true })
writeFileSync(
  'site/index.html',
  readFileSync('viewer/index.html', 'utf8').replace('/*BUNDLE*/', () =>
    script.replaceAll('</script', '<\\/script'),
  ),
)
