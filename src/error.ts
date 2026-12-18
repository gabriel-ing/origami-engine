export class FoldError extends Error {
  readonly severity = 'error'
  step?: string
  progress?: number
  constructor(
    public code: string,
    message: string,
    public suggestion: string,
    public path = '',
  ) {
    super(message)
  }
  toJSON() {
    return { ...this, message: this.message }
  }
}
export function fail(
  code: string,
  message: string,
  suggestion = 'Check the reference and the preceding folds.',
  path = '',
): never {
  throw new FoldError(code, message, suggestion, path)
}
