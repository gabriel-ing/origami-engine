---
name: build-origami-models
description: Build, adapt, diagnose, and validate origami models and folding lessons for gabriel-ing/origami-engine. Use when adding a model or assembly, translating a folding tutorial into engine instructions, checking whether a fold is supported, or debugging a lesson in this engine.
---

# Build models for Origami Engine

## Fast start

1. Locate the actual `gabriel-ing/origami-engine` checkout and follow its `AGENTS.md`. Use its current branch and instructions as the source of truth; the capability summary below is a snapshot and the engine may have changed. Do not assume a scratch copy is the current remote. If there is no checkout, use the available GitHub connector to read the relevant files and obtain a working copy; avoid broad repository scans.
2. Choose one close example from the table below and read it alongside `examples/library.json`. Read only the relevant section of `docs/authoring.md` and, if necessary, `schema/instructions.schema.json`. For assemblies read `docs/assembly.md`; for engine extensions read `docs/engine-handoff.md` and the relevant implementation/tests. `SPEC.md` is a draft, not a statement of current behaviour.
3. Build the source incrementally. Compile the first few steps, then each new tricky motion; keep the last working source and inspect structured errors. Use original material coordinates, track layer choice, and avoid assuming a recipe works on a different base. Check the requested reference image and sequence when adapting a specific model. Do not present a recolour or variation as an exact reproduction.
4. For a finished built-in lesson add `examples/<name>.instructions.json` or `<name>.assembly.json`, register it exactly once in `examples/library.json`, update relevant guide counts and links, and add meaningful geometry/replay tests. Set `assembly: true` for assemblies; set `diamond: true` only for viewer orientation. Those are catalogue properties, not instruction schema fields. Add a camera only if necessary. Check the final silhouette and intermediate motions in the viewer when available.
5. Run the relevant checks below. Report what passed and whether browser, physical-paper, or visual validation was unavailable. Do not label a partial sequence a completed model. A missing recipe is a reason to investigate implementing it, not proof that the request is impossible; if blocked, identify the first unsupported step and the exact prerequisite.

## Run and validate

Use Node 22+ and `npm ci` from the repository root. Build with `npm run build`. To compile a source and retain the report:

```sh
node tools/compile.mjs examples/MODEL.instructions.json MODEL.engine.json > MODEL.report.json
```

The `.engine.json` destination allows the native coupled-motion format; `.fold.json` requests strict Fold Studio-compatible output and rejects coupled motions. Inspect the report and errors; successful compilation alone does not establish a recognisable or physically foldable model. Save generated output outside tracked files. `npm test` builds and runs regular tests; `npm run viewer` builds `site/index.html`; `npm run test:viewer` uses Chromium (`CHROMIUM_PATH` can select a binary). Run browser tests for viewer changes and check desktop and narrow layouts. `npm run test:limits` is opt-in and covers unresolved capabilities, not the regular passing suite. Do not commit generated `dist/` or `site/`.

## Authoring essentials

A source is JSON with `format: "fold-instructions"`, `version: "0.1"`, a `title`, a square `sheet` (`sizeMm`, `outside`, `inside`, `up`), and `steps` with unique IDs starting with a lowercase letter, `op`, and nonblank `text`. Add `profile: "compound"` for recipes. Consult the schema for exact fields and bounds. Points are original material UVs `[u,v]` from bottom left, not current screen positions; `nw`, `ne`, `se`, `sw`, edge midpoints and `center` are supported. Points follow the material through folds and turnovers. Viewer `diamond` changes presentation, not coordinates.

Core `fold` maps `from` to `to` with a 180° fold; choose `direction` and `layers` (`all`, `exposed`, or `previous`) as needed. `unfold` reverses the most recent active fold/hinge and retains its crease; dependent folds must be undone first, and turnover clears undo history. `turnOver` uses `axis: "x"` or `"y"`. A `hinge` rotates the flap of a specifically reopened fold along its crease; prepare creases before raising flaps. `checkpoint` holds a pose.

## Capability map

Recipes have strict starting states and named references; read their guide before use. Available operations include:

- `kiteBase`, `waterbombBase`, `squareBase`, `fishBase`, `fanBase`, `frogBase`, `closeFan`, `rabbitEar`, and `petalFold` in their documented setups.
- `squashFold` and `sinkFold` on the documented quarter-sheet pocket made by two perpendicular valley half folds; `swivelFold` on an isolated half-fold flap. Reverse folds work on specific isolated pockets; nested inside reverses also work on narrowed bird-base points.
- `narrowPoints`, `spreadWings`, `openBody`, and `bendWing` for the prescribed bird base. Wing bending requires opening the body, increasing stations separately on each wing and respects the recipe limits.
- `vertexFold` coordinates four creases at one vertex; `pleatedStar` accepts 8 or 16 points; `miuraFold` accepts 2–12 rows and columns with further geometric constraints. Star and Miura start from a fresh square; only checkpoints follow their collapse. Only checkpoints follow a vertex collapse too.
- Assemblies place independent folded sheets with supported edge joins and tab insertions; see `docs/assembly.md`.

Important limits: arbitrary buried-pocket squash, petal and reverse folds are not general-purpose; recipes enforce specific prerequisites. Core folds are flat 180° motions; partial hinges use existing reopened creases. New flat folds and turnovers require undoing raised hinges. After wing spreading, the supported follow-ups are body opening, wing bends and checkpoints. More general coupled multi-vertex folds, curved locks, closed polyhedra, and smooth freeform paper deformation are not generally supported. Output uses zero-thickness panels; collision and contact checks are sampled, not continuous physical certification. Diagram-based curved shaping (such as the angel's hood) may need an approximation or a new engine capability. Check current repository docs and code before asserting any limitation still applies.

## Choose a starting point

| Need | First file to inspect |
| --- | --- |
| Simple folds, layer selection, turnover | `examples/half.instructions.json`, `examples/heart.instructions.json` |
| Exposed flaps and pleats | `examples/tree.instructions.json`, `examples/frog.instructions.json` |
| Partial wing hinges | `examples/butterfly.instructions.json` |
| Bird base, reverses and articulated wings | `examples/crane.instructions.json`, `examples/dragon.instructions.json` |
| Supported pocket squash or reverse | `examples/squash.instructions.json`, `examples/reverse.instructions.json` |
| Star or tessellation | `examples/star.instructions.json`, `examples/miura.instructions.json` |
| Multi-sheet assembly | `examples/pinwheel.assembly.json`, `docs/assembly.md` |
| Validation and geometry checks | `tests/library.test.mjs`, `tests/advanced.test.mjs`, nearest feature-specific test |

Check each newly introduced motion at intermediate poses as well as its end, including seams, fixed material, layer order, useful landmarks and saved replay where relevant. For a model from an external source, attribute its designer and link the source; write original concise instructions and make fidelity and unverified details clear.
