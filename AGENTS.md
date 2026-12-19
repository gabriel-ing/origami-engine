# Working on Origami Engine

Read [README.md](README.md) and the [guides](docs/README.md) for current
behaviour. [SPEC.md](SPEC.md) is a draft with proposed features.
[PROGRESS.md](PROGRESS.md) records milestones and the roadmap.

For model authoring, use the [build-origami-models skill](.agents/skills/build-origami-models/SKILL.md) for a focused quick start and capability guide.

## Setup and checks

Use Node.js 22+ and npm from the repository root. Install with `npm ci`.

| Command | Purpose |
| --- | --- |
| `npm run build` | Compile TypeScript and generate the standalone Ajv validator in `dist/`. |
| `npm test` | Build and run the regular Node tests in `tests/*.test.mjs`. |
| `npm run build:viewer` | Build the engine, type-check viewer code and bundle the static distribution under `dist/viewer/`. `npm run viewer` is an alias. |
| `npm run preview:viewer` | Serve the built static distribution locally; no engine backend. |
| `npm run test:viewer` | Rebuild and exercise the standalone viewer in offline Chromium. Set `CHROMIUM_PATH` or install with `npx playwright-core install chromium --only-shell`. |
| `npm run bench` | Build and measure median compile times across ten runs per benchmark example. |
| `node tests/player.mjs /path/to/fold-studio` | Optional importer check with a separate Fold Studio checkout. Uses the diagonal fixture. |
| `npm run test:limits` | Opt-in acceptance tests for unresolved capabilities. Both currently fail. Keep these distinct from the regular test suite. |

Run the checks relevant to a change. For viewer changes, include the browser
test and check desktop and narrow layouts. Report which checks ran and any
limits on verification. Use the existing Prettier configuration for changed
TypeScript and JavaScript files.

## Where changes belong

- `schema/instructions.schema.json` and `src/source.ts` define source syntax
  and types. Keep these aligned with `src/index.ts` and the authoring guide.
  Pass raw text when checking duplicate keys.
- `src/chart.ts` and `src/engine.ts` track material subdivision, poses, hinges,
  exposure and undo. Preserve shared indices across every recorded pose.
  Author coordinates are original-sheet UVs. World positions use centred mm.
- `src/recipes.ts`, `src/kinematics.ts`, `src/packet.ts` and `src/wings.ts`
  implement constrained mechanisms. Keep recipes reusable, name their
  prerequisites, and reject unsupported inputs with a structured error.
  Keep wing and packet cuts local to the selected material. Check that
  the opposite side stays fixed. Grid and radial collapses live in
  `src/miura.ts` and `src/star.ts`. Exercise them with the Advanced fixtures
  in `tests/advanced.test.mjs`, including saved replay and intermediate poses.
- `src/player.ts` resolves the lesson and samples exported operations.
  Keep the evaluator deterministic for forward and backward seeks.
  Coordinate changes to saved formats with `src/saved.ts` and `src/worker.ts`.
- `src/check.ts`, `src/contact.ts` and `src/angles.ts` validate the exported
  motion. Keep sampled coverage explicit. Continuous certification and
  coupled Fold Studio export remain open. Preserve strict-option errors
  until the corresponding guarantees and tests are in place.
- `viewer/main.ts` handles controls and worker requests. Only accept the
  latest successful load. Keep style, layer spacing, edge thickness
  and colour overrides local to rendering. The material map stays flat.
  Physical geometry has zero thickness. `viewer/layers.ts` computes display
  offsets from overlapping panels. Keep them out of the evaluator, contact
  checks and exports. Check spacing with the rim disabled. Rendering and
  lighting live in `viewer/render.ts`, `viewer/styles.ts` and `viewer/edges.ts`.
- `tools/viewer.mjs` embeds the worker and examples into a single offline
  file and writes the same catalogue to `dist/viewer/models.json`. The
  generated `site/` mirror is retained for compatibility.
  `tools/catalogue.mjs` discovers all instruction and assembly sources under
  `examples/`. Use `examples/library.json` for optional ordering, group,
  level or orientation overrides; do not duplicate source entries.
  Link finished lessons from the guides and check their finished shape.
  Run `npm run covers` after adding or changing lessons, cameras or rendering.
  Commit `viewer/covers.json` so the library can display final poses offline
  without compiling lessons while browsing.
  The catalogue controls difficulty and diamond orientation. Keep both
  out of the instruction schema and saved formats.
  Keep generated `dist/` and `site/` files out of commits.

## Regression checks

Use the JSON examples as executable fixtures. The first JSON block in
`SPEC.md` must match `examples/diagonals.instructions.json`. When intentionally
changing the wire format, regenerate the diagonal fixture with the CLI,
review the diff and check the importer when available. For new motions,
check intermediate samples, seams, layer order and the final landmarks.
Update the guides when changing commands, supported operations, file formats,
viewer controls or known limitations.

