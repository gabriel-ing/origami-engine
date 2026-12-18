# Compile and replay

Run commands from the repository root with Node.js 22 or newer. For the
browser interface, see the [viewer guide](README.md). For input syntax,
see [Write a lesson](authoring.md).

## Command line

```sh
npm ci
npm run build
node tools/compile.mjs examples/heart.instructions.json heart.fold.json > heart.report.json
node tools/compile.mjs examples/crane.instructions.json crane.engine.json > crane.report.json
node tools/compile.mjs examples/pinwheel.assembly.json ornament.assembly.json > ornament.report.json
```

Use different paths for source, lesson and report. The CLI writes the
lesson through a temporary file, then renames it into place. The report goes
to standard output. Errors go to standard error as JSON with a nonzero exit
code. Shell redirection can truncate an existing report before the CLI runs.

| File | JSON format | Consumer |
| --- | --- | --- |
| `*.instructions.json` | `fold-instructions` version `0.1` | Compiler or viewer |
| `*.fold.json` | `fold-spec` | Viewer or compatible Fold Studio reader for rigid and hinge moves |
| `*.engine.json` | `origami-engine` for coupled motions | Native viewer and evaluator |
| `*.assembly.json` | `assembly-instructions` or `origami-assembly` | [Assembly compiler and native viewer](assembly.md) |
| `*.report.json` | Compile or replay report | Author or test tooling |

A destination ending in `.fold.json` requests strict Fold Studio output.
Every other destination uses automatic selection, including `.engine.json`.
The JSON `format` field identifies the result. An automatic build with
only hinges and rigid turns still produces `fold-spec`. Partial hinges use
the same moving face IDs and a signed relative `angleDeg`. The saved reader
accepts nonzero hinge turns up to 180° in either direction. Rigid turnovers
still require exactly 180° in magnitude.

## JavaScript

After building, run this example from the repository root.

```sh
node --input-type=module <<'EOF_JS'
import { readFileSync } from 'node:fs'
import { compile, sample } from './dist/index.js'

const source = readFileSync('examples/half.instructions.json', 'utf8')
const { lesson, report } = compile(source, { output: 'auto', contact: 'sampled' })
const { meshes, operations } = lesson.geometry
const halfway = sample(meshes[0], operations[0], 0.5)
console.log(lesson.format, report.contact, halfway.length)
EOF_JS
```

- `parse(input)` validates instructions and names. A parsed object or text
  works. Pass raw JSON text to catch duplicate keys.
- `compile(input, options?)` resolves single-sheet instructions and returns
  `{ lesson, report }`. Compilation errors are `FoldError` instances.
  Use `error.toJSON()` to retain the message with the diagnostic fields.
- `sample(mesh, operation, t)` returns vertex positions in millimetres for
  geometric progress from 0 to 1. For the viewer's timing, convert elapsed
  fraction `u` to `u * u * (3 - 2 * u)` before sampling. A checkpoint has
  no operation. Show the preceding endpoint.

For multiple sheets, use [`compileAssembly`, `openAssembly` and
`sampleAssembly`](assembly.md#javascript). The CLI compiles assembly
source. The viewer uses `format` to distinguish source from saved data. Keep the files
separate even though both use the same extension.

## Worker

Load `dist/worker.js` as a module worker from a served application. For
offline use, `npm run viewer` bundles the worker into the HTML file.

| Request | Behaviour |
| --- | --- |
| `{ id, source, options }` | Compile single-sheet instructions. The numeric request ID is returned unchanged. Omit `options` to use the defaults. |
| `{ id, action: 'open', source }` | Open raw JSON text for a single sheet or an assembly, either source or saved. |

Success returns `{ id, lesson, report }`. For an assembly use `action: 'open'`
with source or saved JSON. The result also includes `placed` for
`sampleAssembly`. Failure returns `{ id, error }`.

The single-sheet reader accepts this engine's single-square, single-mesh
English exports with `specVersion` set to `1.0.0-draft.1`. Each moving
step runs one complete operation. Calls to `compile` always expect source.

## Reports

The single-sheet compiler records expanded step IDs, their authored parents and JSON
paths in `sourceMap`. It includes recipe revisions, material references,
target errors, metrics, area error and sample times per operation.

A saved single-sheet lesson has no original instruction source. On reopen, the worker
checks the structure and replays the exported triangles through the sampled
validator. The resulting report has `kind: "replay"`. It includes strain,
seam, angle, area and sample data. Compile the original instructions for
source paths, recipe revisions and target errors.

An assembly report contains `contact: "sampled"`, a `units` array of reports
in unit definition order and a `samples` map keyed by part ID. Reopening
sets `kind: "replay"` on each unit report. The pinwheel has two unit
reports and eight placements. Its stationary first part contributes one
sample and each of seven slides contributes 33, for 232 placement samples.
Unit folding samples are counted separately.

## Limits and diagnostics

Both single-sheet output formats share a limit of 500 teaching steps, 2,000 vertices,
3,000 faces and 12,000,000 bytes per resolved lesson. The viewer also
checks local file size before reading. Contact is sampled. A narrow
intersection between samples can escape detection even with small strain
and seam errors.

| Diagnostic | What to check |
| --- | --- |
| `E_SCHEMA`, `E_ID`, `E_REF` | Inspect the reported path, field names, step IDs and references to earlier moves. |
| `E_TRAPPED`, `E_AMBIGUOUS` | Check which side is up and choose a point on an accessible flap. |
| `E_SEAM` | Check that the named crease is straight in the current pose and every shared vertex stays attached. |
| `E_UNDO` | Unfold the latest active fold first. A turnover clears history and a coupled move blocks undo across it. |
| `E_TARGET`, `E_SUBSET` | Check the recipe's starting shape, angle and gap against a working example. |
| `E_LAYER_ENCODING` | Use `.engine.json` for coupled moves and `.assembly.json` for multiple sheets. Both need the native viewer. |
| `E_CONTACT`, `E_INDETERMINATE` | Inspect the reported motion or reduce complexity. Requesting `contact: 'continuous'` always fails with `E_INDETERMINATE`. |
| `E_LESSON` | Check the saved file's version, mesh, operations and timeline. Regenerate it from source if available. |

The [draft specification](../SPEC.md) covers the geometry contract and
additional diagnostic codes. The [limits tests](../tests/limits.mjs)
track continuous contact certification and coupled Fold Studio output.
