import { openDocument } from './saved.js'
import type { CompileOptions } from './index.js'
import { compile, FoldError } from './index.js'

self.onmessage = ({
  data,
}: {
  data:
    | { id: number; source: unknown; options?: CompileOptions; action?: 'compile' }
    | { id: number; source: string; action: 'open' }
}) => {
  try {
    const result =
      data.action === 'open' ? openDocument(data.source) : compile(data.source, data.options)
    self.postMessage({ id: data.id, ...result })
  } catch (error) {
    self.postMessage({
      id: data.id,
      error:
        error instanceof FoldError
          ? error.toJSON()
          : { code: 'E_INTERNAL', message: String(error) },
    })
  }
}
