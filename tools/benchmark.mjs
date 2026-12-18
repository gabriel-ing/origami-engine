import { readFileSync } from 'node:fs'
import { compile } from '../dist/index.js'
for (const name of ['half', 'dog', 'bird', 'reverse', 'crane']) {
  const source = readFileSync('examples/' + name + '.instructions.json', 'utf8')
  const { report, lesson } = compile(source)
  const trials = Array.from({ length: 10 }, () => {
    const t = performance.now()
    compile(source)
    return performance.now() - t
  }).sort((a, b) => a - b)
  console.log(
    name,
    lesson.geometry.meshes[0].faces.length,
    'faces',
    Object.values(report.samples).flat().length,
    'poses',
    ((trials[4] + trials[5]) / 2).toFixed(2),
    'ms median',
  )
}
