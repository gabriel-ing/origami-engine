import { readFileSync, writeFileSync, renameSync, rmSync, statSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { compile, FoldError } from '../dist/index.js'
const [, , src, out] = process.argv
let tmp
try {
  if (
    !src ||
    !out ||
    resolve(src) === resolve(out) ||
    (existsSync(out) && statSync(src).ino === statSync(out).ino)
  )
    throw new FoldError(
      'E_OUTPUT',
      'Expected separate source and output paths.',
      'Use node tools/compile.mjs source.json output.json',
    )
  const { lesson, report } = compile(readFileSync(src, 'utf8'), {
    output: out.endsWith('.fold.json') ? 'fold-spec' : 'auto',
  })
  const dest = out + '.' + process.pid + '.tmp'
  writeFileSync(dest, JSON.stringify(lesson), { flag: 'wx' })
  tmp = dest
  renameSync(dest, out)
  console.log(JSON.stringify(report))
} catch (e) {
  if (tmp) rmSync(tmp, { force: true })
  console.error(
    JSON.stringify(e instanceof FoldError ? e : { code: 'E_OUTPUT', message: e.message }),
  )
  process.exitCode = 1
}
