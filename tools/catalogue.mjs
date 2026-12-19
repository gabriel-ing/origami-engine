import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const suffix = /\.(instructions|assembly)\.json$/
const root = fileURLToPath(new URL('../examples/', import.meta.url))

// The source files are the catalogue. library.json supplies optional presentation
// metadata and ordering; new source files don't need a separate registration.
export function catalogue(directory = root) {
  const filenames = readdirSync(directory, { withFileTypes: true })
    .filter((item) => item.isFile() && suffix.test(item.name))
    .map((item) => item.name)
    .sort()
  const metadataPath = join(directory, 'library.json')
  const metadata = existsSync(metadataPath) ? JSON.parse(readFileSync(metadataPath, 'utf8')) : []
  if (!Array.isArray(metadata)) throw Error('examples/library.json must contain an array.')
  const overrides = new Map()
  for (const entry of metadata) {
    if (!entry || typeof entry.file !== 'string' || !entry.file || /[\\/]/.test(entry.file))
      throw Error('Invalid catalogue file name.')
    const name = entry.file + (entry.assembly ? '.assembly.json' : '.instructions.json')
    if (!filenames.includes(name)) throw Error('Catalogue metadata refers to missing file: ' + name)
    if (overrides.has(name)) throw Error('Duplicate catalogue metadata: ' + name)
    overrides.set(name, entry)
  }
  const ordered = [...overrides.keys(), ...filenames.filter((name) => !overrides.has(name))]
  return ordered.map((name) => {
    const source = readFileSync(join(directory, name), 'utf8')
    const { title } = JSON.parse(source)
    if (typeof title !== 'string' || !title.trim()) throw Error('Missing model title: ' + name)
    const assembly = name.endsWith('.assembly.json')
    const override = overrides.get(name)
    return {
      file: name.replace(suffix, ''),
      group: override?.group || (assembly ? 'Advanced' : 'Models'),
      ...(override?.level !== undefined ? { level: override.level } : {}),
      ...(override?.diamond !== undefined ? { diamond: override.diamond } : {}),
      ...(assembly ? { assembly: true } : {}),
      source,
      title,
    }
  })
}

// An edited or reoriented lesson must never show an obsolete snapshot.
export function coverKey({ file, source, diamond }) {
  return (
    file +
    '-' +
    createHash('sha256')
      .update(JSON.stringify([!!diamond, JSON.parse(source)]))
      .digest('hex')
      .slice(0, 16)
  )
}
