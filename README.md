# Origami Engine

Compile material-point instructions into folding lessons and [multi-sheet assemblies](docs/assembly.md)
for the offline viewer. Rigid and hinge motions also export to Fold Studio.
Start with the [viewer guide](docs/README.md), [authoring guide](docs/authoring.md)
or [compiler reference](docs/engine.md). See the [draft spec](SPEC.md),
[implementation history and roadmap](PROGRESS.md) and [repository guide](AGENTS.md).

Install Node 22+ for development and run the following commands.

```sh
npm ci
npm test
node tools/compile.mjs examples/dog.instructions.json dog.fold.json > dog.report.json
npm run viewer
```

The optional `node tests/player.mjs /path/to/fold-studio` importer test
requires a separate Fold Studio checkout. The compiler and
player data have no server dependency. Import compile from dist/index.js in
a browser or post {id, source} to dist/worker.js as a module worker. Source
can be a parsed object or JSON text. Pass text to detect duplicate keys.
The result contains lesson and report. Worker failures carry a structured
error and the original request ID.

Try the [half fold](examples/half.instructions.json), [diagonals](examples/diagonals.instructions.json),
[dog face](examples/dog.instructions.json) and [envelope](examples/envelope.instructions.json).
The [paper heart](examples/heart.instructions.json) combines a turnover with
valley and mountain folds in 12 steps.
The [butterfly](examples/butterfly.instructions.json) uses partial hinges to pose each wing independently.
The [crane](examples/crane.instructions.json) expands to 32 native motions.

## Offline viewer

Run `npm run viewer` and open `site/index.html` directly in a browser. The
file includes the compiler worker, player and 25 lessons. Choose **Library**
to browse **Christmas**, **Models**, **Advanced** or **Practice**. Each card opens the
finished model. Press **Play** to start folding, or use the example dropdown
to begin on the first instruction. The [Christmas collection](docs/README.md#christmas-collection)
has five levels from a Santa hat to a three-tier tree. The
[advanced collection](docs/README.md#advanced-collection) adds the Ember dragon,
Solstice star, a 100-panel Miura tessellation and an eight-sheet
[pinwheel ornament](examples/pinwheel.assembly.json).

**Open JSON** accepts source instructions and this engine's exports from
**Save lesson**. These use `.fold.json` for rigid and hinge motions,
`.engine.json` for coupled motions and `.assembly.json` for assemblies. Files over 12 MB are rejected.

Under **Inspect paper**, choose a **Render style**. Natural paper (the
default) adds fine grain and shadows between layers. Soft matte gives a
smooth finish, Metallic foil adds moving highlights, Ink diagram emphasises
fold lines, and Original restores the previous look. The style stays selected
when switching lessons in the same session. It only affects the viewer, so
saved lessons and reports stay unchanged.

Choose **Layers** for a low viewing angle and adjust **Layer spacing**
under **Inspect paper** or below playback on narrow screens. The default
is 35%. Increase it to trace a flap through the stack, or use 0% to see the
exact folded pose. **Edge thickness**
controls the rim separately (0–6 px, default 2 px). The solver still uses
zero-thickness paper. **Material map** disables all three appearance controls.

Opening a saved lesson rechecks the mesh, timeline and sampled motions
without requiring the source. **Save report** then exports a replay report.
Source references and original target errors are only available when
compiling instructions. A failed import leaves the previous lesson selected.

Run the offline browser test with `npm run test:viewer`. Set `CHROMIUM_PATH`
to a local Chromium executable or install the test browser first with
`npx playwright-core install chromium --only-shell`.
