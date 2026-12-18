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
requires a separate Fold Studio checkout. The compiler and player run offline.
Use `compile` for single-sheet instructions and `compileAssembly` for
multi-sheet instructions. Both accept parsed objects or JSON text. Pass
text to detect duplicate keys. The [worker](docs/engine.md#worker) opens
either source or saved JSON with `{ id, action: 'open', source }`.

## Reusable folds

| Try | What to inspect |
| --- | --- |
| [Butterfly](examples/butterfly.instructions.json) | Two reopened creases let the wings turn independently. |
| [Jumping frog](examples/frog.instructions.json) | A waterbomb base opens into four legs. The final return pleat leaves the forelegs fixed. |
| [Four creases at one vertex](docs/authoring.md#four-creases-at-one-vertex) | Hold one panel fixed and specify angles for a coordinated collapse. |
| [Pinwheel ornament](examples/pinwheel.assembly.json) | Eight folded kites meet along straight edges. Each sheet keeps its own pose. |

See [milestone results and limits](PROGRESS.md#reusable-folds-and-assemblies) for test coverage and open work.

Try the [half fold](examples/half.instructions.json), [diagonals](examples/diagonals.instructions.json),
[dog face](examples/dog.instructions.json) and [envelope](examples/envelope.instructions.json).
The [paper heart](examples/heart.instructions.json) combines a turnover with
valley and mountain folds in 12 steps.
The [crane](examples/crane.instructions.json) expands to 32 native motions.

## Web app and offline viewer

Run `npm run viewer` and open `site/index.html` directly in a browser, or
serve the generated `site/` directory with any static web host. Origami Atelier
is the responsive viewer; the compiler, validator and player run in the browser.
Every `examples/*.instructions.json` and `examples/*.assembly.json` source is
included automatically. The static host serves `models.json` from the same build;
the HTML also embeds all examples for offline use. No backend or GitHub credentials
are needed. Rebuild and redeploy the static directory after changing models. The Viewer CI
workflow builds a private static-site artifact on each push to main; a static
host can use the same build command and publish directory (`site/`).

To add a model, put a source file in `examples/`. Optionally add an entry to
`examples/library.json` to select a collection, level, orientation or ordering.
Unlisted instruction files appear under Models; assemblies appear under Advanced. Choose **Library**
to browse **Christmas**, **Models**, **Advanced** or **Practice**. Each card opens the
finished model. Press **Play** to start folding, or use the example dropdown under **Files & validation**
to begin on the first instruction. The [Christmas collection](docs/README.md#christmas-collection)
has five levels from a Santa hat to a three-tier tree. The
[advanced collection](docs/README.md#advanced-collection) adds the Ember dragon,
Solstice star, a 100-panel Miura tessellation and an eight-sheet
[pinwheel ornament](examples/pinwheel.assembly.json).

Under **Files & validation**, **Open JSON** accepts source instructions and this engine's exports from
**Save lesson**. These use `.fold.json` for rigid and hinge motions,
`.engine.json` for coupled motions and `.assembly.json` for assemblies. Files over 12 MB are rejected.

Under **View & paper settings**, choose a **Render style**. Natural paper (the
default) adds fine grain and shadows between layers. Soft matte gives a
smooth finish, Metallic foil adds moving highlights, Ink diagram emphasises
fold lines, and Original restores the previous look. The style stays selected
when switching lessons in the same session. It only affects the viewer, so
saved lessons and reports stay unchanged.

For a single sheet, choose **Layers** for a low viewing angle and adjust **Layer spacing**
under **View & paper settings**. The default
is 35%. Increase it to trace a flap through the stack, or use 0% to see the
exact folded pose. **Edge thickness**
controls the rim separately (0–6 px, default 2 px). The solver still uses
zero-thickness paper. **Material map** disables all three appearance controls.

Assembly playback begins with folded units. It uses their original colours
and hides the material map, colour overrides, spacing and rim controls.

Opening a saved lesson rechecks the mesh, timeline and sampled motions
without requiring the source. **Save report** then exports a replay report.
Source references and original target errors are only available when
compiling instructions. A failed import leaves the previous lesson selected.

Run the offline browser test with `npm run test:viewer`. Set `CHROMIUM_PATH`
to a local Chromium executable or install the test browser first with
`npx playwright-core install chromium --only-shell`.

