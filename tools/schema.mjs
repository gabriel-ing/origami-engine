// Generate a self-contained CSP-safe validator. No runtime schema fetch or eval.
import Ajv from 'ajv/dist/2020.js'
import standalone from 'ajv/dist/standalone/index.js'
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'
for (const [name, out] of [
  ['instructions', 'validate'],
  ['assembly', 'validateAssembly'],
]) {
  const schema = JSON.parse(readFileSync('schema/' + name + '.schema.json'))
  const ajv = new Ajv({
    strictTypes: false,
    code: { source: true },
    ownProperties: true,
    allErrors: true,
  })
  await build({
    stdin: {
      contents: standalone(ajv, ajv.compile(schema)) + ';module.exports=module.exports.default;',
      resolveDir: process.cwd(),
    },
    bundle: true,
    format: 'esm',
    outfile: 'dist/' + out + '.js',
  })
}
