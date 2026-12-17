import { compile, FoldError } from './index.js'
self.onmessage = ({ data }: { data: { id: number; source: unknown } }) => {
  try {
    self.postMessage({ id: data.id, ...compile(data.source) })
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
