import type { CompileOptions } from './index.js'
import { compile, FoldError } from './index.js'
self.onmessage = ({
  data,
}: {
  data: { id: number; source: unknown; options?: CompileOptions }
}) => {
  try {
    self.postMessage({ id: data.id, ...compile(data.source, data.options) })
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
