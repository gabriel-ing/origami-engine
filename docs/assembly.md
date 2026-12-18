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

For example, fold two identical squares from north to south, naming that
unit `folded`. This pair of placements inserts the second unit from the right.

```json
[
  {"id":"host","unit":"folded","angleDeg":0,"entryMm":[0,0,0],"join":{"kind":"origin","anchor":[0.5,0.25]},"text":"Place the first unit."},
  {"id":"insert","unit":"folded","angleDeg":0,"entryMm":[150,0,0],"join":{"kind":"tuck","part":"host","tab":[0.1,0.2],"between":[[0.8,0.2],[0.8,0.8]]},"text":"Slide the second unit between the two layers."}
]
```

Tucks support flat XY packets. The tab path is checked against closed pocket
hinges and the final overlap must reach both walls. The model has zero
thickness and does not simulate friction or certify that a joint bears weight.
Edge joins align units without fastening them. Contact checks sample 33 poses
per slide. Crossings between samples may escape detection.

## JavaScript

```js
import { compileAssembly, openAssembly, sampleAssembly } from './dist/index.js'
const result = compileAssembly(source)
const saved = openAssembly(JSON.stringify(result.lesson))
const sheets = sampleAssembly(saved, 1, 0.5)
```

The index is zero-based and progress runs from 0 to 1. Each returned sheet
has its own `id`, unit reference, mesh, positions in millimetres and layer
ranks. Ranks increase along the placed sheet’s `layerAxis`. Turning a flat
pocket upside down reverses the order of its walls in world space.
Vertex and face IDs are local to the sheet. Replay a unit's individual
folds with the ordinary `sample` function on its saved document.

The limits are 16 unit definitions, 32 parts, 2,000 placed vertices,
3,000 placed triangles and 12 MB of resolved JSON. Expensive contact
checks can exhaust the pair budget and return `E_INDETERMINATE`.
