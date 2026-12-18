interface SchemaIssue {
  instancePath: string
  schemaPath: string
  message: string
  params: { unevaluatedProperty?: string; missingProperty?: string }
}
declare const validate: { (value: unknown): boolean; errors: SchemaIssue[] }
export default validate
