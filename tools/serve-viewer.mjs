import { createServer } from 'node:http'
import { existsSync, readFileSync } from 'node:fs'

const html = new URL('../dist/viewer/index.html', import.meta.url)
const models = new URL('../dist/viewer/models.json', import.meta.url)
if (!existsSync(html) || !existsSync(models)) {
  console.error('Viewer distribution is missing. Run npm run build:viewer first.')
  process.exit(1)
}

const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 4173)
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('PORT must be an integer from 1 to 65535.')
  process.exit(1)
}

// This serves only the generated files. There is no engine endpoint or
// filesystem browsing; the worker compiles models in the browser.
const files = new Map([
  ['/', [html, 'text/html; charset=utf-8']],
  ['/index.html', [html, 'text/html; charset=utf-8']],
  ['/models.json', [models, 'application/json; charset=utf-8']],
])
const server = createServer((request, response) => {
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(405, { Allow: 'GET, HEAD' })
    return response.end()
  }
  const asset = files.get(request.url.split('?')[0])
  if (!asset) {
    response.writeHead(404)
    return response.end('Not found')
  }
  const [file, contentType] = asset
  try {
    const body = readFileSync(file)
    response.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': body.length,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    })
    response.end(request.method === 'HEAD' ? undefined : body)
  } catch {
    response.writeHead(404)
    response.end('Distribution not found; rebuild the viewer.')
  }
})
server.on('error', (error) => {
  console.error(error.message)
  process.exitCode = 1
})
server.listen(port, host, () => {
  const address = host.includes(':') ? '[' + host + ']' : host
  console.log('Static viewer running at http://' + address + ':' + port)
})
