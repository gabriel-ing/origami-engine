# Assemble folded sheets

The [pinwheel ornament](../examples/pinwheel.assembly.json) uses two colourways
of a kite module. Eight independent sheets meet at the centre. Each module
keeps its original material coordinates, colours and folding operations.
The assembly timeline starts with the folded modules.

```sh
npm run build
node tools/compile.mjs examples/pinwheel.assembly.json ornament.assembly.json > ornament.report.json
```

The [assembly schema](../schema/assembly.schema.json) accepts version `0.1`.
Use `format: "assembly-instructions"` for source. Each item in `units` has
a unique `id` and a `document` containing a complete single-sheet instruction
file. The resolved `origami-assembly` file stores the compiled unit lessons.
The Fold Studio format supports a single sheet only.

## Place a unit

Each item in `parts` names a unit by `unit`, gives the physical sheet its
own `id`, and supplies learner-facing `text`. Place the parts in array order.

- Rotate the folded unit by `angleDeg` around `axis`, a direction vector
  defaulting to positive Z. Rotation follows the right-hand rule.
- The `join` anchors below use original material UVs in the range 0 to 1.
  The engine finds their positions on the folded unit and translates it
  to align the anchors.
- Set `entryMm` to the starting offset relative to the final placement.
  The new sheet slides along a straight path to its seat. Earlier parts
  stay still. Use `[0,0,0]` for a placement without a slide.

| Join kind | Fields and checks |
| --- | --- |
| `origin` | Required on the first part. Its `anchor` lands at the world origin. |
| `edge` | Give an earlier `part`, two `from` points on the new unit and two `to` points on the earlier one. The complete segments must be straight, equal in length and parallel in the same direction after rotation. |
| `tuck` | Give an earlier `part`, a `tab` point on the new unit and two points `between` on distinct layers of the earlier one, ordered bottom to top. All three anchors must meet. The incoming sheet slides between the two ranks from an open edge. |

### Try a two-sheet tuck

Save the following as `tuck.assembly.json` and choose **Open JSON** in the
[viewer](README.md). Each 150 mm sheet folds north to south. At step 2 the
second sheet slides in from the right. The two `between` points differ in
material coordinates but coincide after folding.

```json
{
  "format": "assembly-instructions",
  "version": "0.1",
  "title": "Two-sheet tuck",
  "units": [{
    "id": "folded",
    "document": {
      "format": "fold-instructions",
      "version": "0.1",
      "title": "Pocket",
      "sheet": { "sizeMm": 150, "outside": "#285BA4", "inside": "#FFF4D8", "up": "inside" },
      "steps": [
        { "id": "half", "op": "fold", "from": "north", "to": "south", "text": "Fold the top edge down to the bottom edge." }
      ]
    }
  }],
  "parts": [
    {
      "id": "host", "unit": "folded", "angleDeg": 0, "entryMm": [0, 0, 0],
      "join": { "kind": "origin", "anchor": [0.5, 0.25] },
      "text": "Place the first unit."
    },
    {
      "id": "insert", "unit": "folded", "angleDeg": 0, "entryMm": [150, 0, 0],
      "join": { "kind": "tuck", "part": "host", "tab": [0.1, 0.2], "between": [[0.8, 0.2], [0.8, 0.8]] },
      "text": "Slide the second unit between the two layers."
    }
  ]
}
```

To turn the host over, set its `axis` to `[1, 0, 0]` and its `angleDeg` to
180. Reverse the two entries in `between` because the upper wall is now
underneath. Keeping the old order produces `E_TARGET`. A slide from
`[0, 150, 0]` on the original host crosses the closed spine and produces
`E_CONTACT`.

For a right-angle **edge** join, keep the original host and replace the
second part with the following object. The two bottom edges meet, with the
new unit standing 75 mm above the first.

```json
{
  "id": "wall", "unit": "folded", "axis": [1, 0, 0], "angleDeg": 90,
  "entryMm": [0, 0, 75],
  "join": {
    "kind": "edge", "part": "host",
    "from": [[0, 0], [1, 0]], "to": [[0, 0], [1, 0]]
  },
  "text": "Lower the upright unit until the two bottom edges meet."
}
```

### Contact checks

Tucks support flat XY packets. The tab path is checked against closed pocket
hinges and the final overlap must reach both walls. The model has zero
thickness and does not simulate friction or certify that a joint bears weight.
Edge joins align units without fastening them. Contact checks sample 33 poses
per slide. Crossings between samples may escape detection.

## JavaScript

After `npm run build`, run this from the repository root to sample the
second kite halfway through its slide.

```sh
node --input-type=module <<'EOF_JS'
import { readFileSync } from 'node:fs'
import { compileAssembly, openAssembly, sampleAssembly } from './dist/index.js'

const source = readFileSync('examples/pinwheel.assembly.json', 'utf8')
const result = compileAssembly(source)
const saved = openAssembly(JSON.stringify(result.lesson))
const sheets = sampleAssembly(saved, 1, 0.5)
console.log(sheets.map(sheet => sheet.id)) // [ 'ray1', 'ray2' ]
EOF_JS
```

Save `result.lesson` for replay. The engine recomputes `placed` and the
[validation report](engine.md#reports) each time it opens the file.

The index is zero-based and progress runs from 0 to 1. Each returned sheet
has its own `id`, unit reference, mesh, positions in millimetres and layer
ranks. Ranks increase along the placed sheet’s `layerAxis`. Turning a flat
pocket upside down reverses the order of its walls in world space.
Vertex and face IDs are local to the sheet. Replay a unit's individual
folds with the ordinary `sample` function on its saved document.

The limits are 16 unit definitions, 32 parts, 2,000 placed vertices,
3,000 placed triangles and 12 MB of resolved JSON. Expensive contact
checks can exhaust the pair budget and return `E_INDETERMINATE`.
