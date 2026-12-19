# Write a lesson

Save this as `half.instructions.json` and use **Open JSON** in the
[offline viewer](README.md). The right edge lands on the left edge.

```json
{
  "format": "fold-instructions",
  "version": "0.1",
  "title": "Half fold",
  "sheet": {
    "sizeMm": 150,
    "outside": "#285BA4",
    "inside": "#FFF4D8",
    "up": "inside"
  },
  "steps": [
    {
      "id": "half",
      "op": "fold",
      "from": "east",
      "to": "west",
      "text": "Bring the right edge to the left edge."
    }
  ]
}
```

Try changing `to` to `center`. The crease moves halfway between the
right edge and the centre. Update `text` to match the new move. The engine
uses the structured fields for geometry and displays the text to the learner.

These instructions describe one square. For several sheets, use an
[assembly](assembly.md) and embed one instruction document per unit type.

## File rules

- Use one square sheet, 1 to 10,000 mm per side. Use six-digit hex colours
  and choose which pigment faces up with `inside` or `outside`.
- The default profile is `core`. Add `"profile": "compound"` at the document
  root to use recipes. Both profiles accept the core moves.
- Give every step an `id`, `op` and nonblank `text`. A step can have a
  custom `title`. IDs start with a lowercase letter and can contain up to
  48 ASCII letters, digits or underscores in total. Avoid built-in point
  names and duplicate IDs.
- Use 1–500 steps. The 500-step limit also applies after recipe expansion.
  A motion defaults to 2,200 ms. Optional `durationMs` is an integer from
  1,400 to 60,000. An explicit recipe duration is split across its steps,
  each of which needs at least 1,400 ms.
- The [schema](../schema/instructions.schema.json) lists accepted fields.
  Unknown fields fail validation. Render style, layer spacing and edge thickness
  are viewer settings. Keep them out of the JSON.

## Points move with the paper

A point is a place on the original sheet. In a pair `[u, v]`, both numbers
range from 0 to 1. Start at the bottom left, increase `u` to move right
and `v` to move up. The compiler finds the current position of that material
before each fold. After a left-to-right turnover, `ne` appears on the left.

| Position on the original sheet | Names or coordinates |
| --- | --- |
| Corners clockwise from top left | `nw`, `ne`, `se`, `sw` |
| Corner aliases in the same order | `topLeft`, `topRight`, `bottomRight`, `bottomLeft` |
| Edge midpoints | `north`, `east`, `south`, `west` |
| Centre | `center` or `[0.5, 0.5]` |
| Quarter of the way across the bottom edge | `[0.25, 0]` |

## Core moves

| Operation | How to use it |
| --- | --- |
| `fold` | Set `from` and `to`. The sheet turns 180° around their perpendicular bisector. The default `direction` is `valley`. Use `mountain` to fold behind. The default `layers` is `all`. Use `exposed` to select an accessible connected flap. Use `previous` for the return of a pleat, moving only material from the immediately preceding fold. The new hinge must keep all other seams attached. |
| `hinge` | Rotate a reopened flap about its own crease by a relative angle. See [Partial hinges](#partial-hinges). |
| `unfold` | Set `of` to the most recent active fold or hinge ID. The inverse retains the crease. Undo dependent folds first. A turnover clears the undo history. |
| `turnOver` | Use `axis` of `y` to swap left and right or `x` to swap top and bottom. |
| `checkpoint` | Hold the previous pose for a reading step. Place it after a motion and omit `durationMs`. |

The [dog face](../examples/dog.instructions.json) uses `face.tip` to lift
the original moving point of the earlier `face` fold. The `exposed` option
lets the nose lift separately. The [heart](../examples/heart.instructions.json)
uses a turnover, then three mountain folds to shape the top and sides.

In the [jumping frog](../examples/frog.instructions.json), the `spring` fold
moves the rear packet. The next fold, `return`, uses `"layers": "previous"`
to move only the part of that packet on the moving side of the new crease.
Choose a `from` point on that material. A missing active fold or a point
outside its moving region produces `E_REF`.

### Partial hinges

First make and reopen a fold. Its original moving material stays addressable
for `hinge`, even if later folds divide it into smaller faces. This sequence
raises the left quarter of a square and then lowers it to 40°.

```json
[
  { "id": "left", "op": "fold", "from": "west", "to": "center", "text": "Fold the left edge to the centre." },
  { "id": "release", "op": "unfold", "of": "left", "text": "Open the strip." },
  { "id": "lift", "op": "hinge", "target": "left.flap", "crease": "left.crease", "direction": "valley", "angleDeg": 60, "text": "Lift the left strip 60°." },
  { "id": "lower", "op": "hinge", "target": "left.flap", "crease": "left.crease", "direction": "mountain", "angleDeg": 20, "text": "Lower it by 20°." }
]
```

- Pair `target` and `crease` from the same reopened fold. Use a single connected
  crease that remains straight. A bent crease or trapped flap fails compilation.
- Each turn is relative to the current pose. In the original guide pose,
  `valley` lifts the moving side towards +Z and `mountain` turns it away.
  That direction follows the crease when the paper moves. Supply a positive
  `angleDeg` below 180°. The turn must stop short of closing the hinge flat.
- Prepare all guides and flat shaping first. While a partial hinge is active,
  use another `hinge`, a `checkpoint` or `unfold`. Undo hinges in reverse order
  to resume flat folding. A compensating turn still counts as an active hinge.
- After a coupled move, make fresh guides on the flat packet. Multiple
  seams may share one straight axis if the moving packet stays in its guide
  pose until lifted. Use a separate guide for each side of the hammerhead.
  Overlapping tilted layers cannot be separated.
  They keep existing layer ranks and crease marks. Only `fold` promises a
  point-to-point landing.

## Compound moves

These recipes support specific starting shapes. The names below come from
the examples. If you rename a producing step, update its references too.

| Operation | Supported construction |
| --- | --- |
| `kiteBase` | Start with a fresh square or a series of setup folds, each immediately undone with `unfold`. Bring the left and bottom edges to the southwest–northeast diagonal in two folds. |
| `waterbombBase` | Start with a fresh square. Precrease the horizontal and both diagonals, then tuck the sides into a double triangle. Its apex lies at the origin. |
| `rabbitEar` | Set `tip` to `nw`, `ne`, `se` or `sw`. Fold the triangular half at that corner, leaving the other half fixed. After `kiteBase`, choose `nw` or `se` once each in either order. The engine reopens only that kite flap before pinching. Optional `swing` selects the side as for `packetEar`. |
| `packetEar` | Set `center`, `tip`, `angleDeg`, `swing` and `layers: "all"` to pinch a flat stack. See [Layered packets](#layered-packets). |
| `fanBase` | Gather a fresh square into eight paired walls. A step named `fan` exposes four edge tips for `petalFold`. |
| `closeFan` | Flatten the gathered walls together after all four petals have been lifted. |
| `frogBase` | Expand into `fanBase`, four petal folds and `closeFan`. The [jumping frog](../examples/frog.instructions.json) uses the simpler waterbomb construction. |
| `fishBase` | Start with a fresh square. Pinch two opposite rabbit ears at `sw` and `ne`. |
| `squareBase` | Start the lesson with the inside facing up. A step named `base` establishes `base.front` and `base.back`. |
| `petalFold` | Target `base.front`, turn over on `y`, then target `base.back`. Each call includes guide folds and releases. On a gathered fan, target `fan.east`, `fan.north`, `fan.west` and `fan.south` once each in any order. |
| `narrowPoints` | Turn the completed bird base back to the first side and target `base`. The crane names this step `bird`. |
| `insideReverseFold` | On the narrowed base, pair `bird.left` with `bird.leftRoot` or `bird.right` with `bird.rightRoot` as `target` and `crease`. For each further bend, pair the previous step’s `.tip` and `.headLine` (up to four reverses per side). Use `angleDeg` from 1 up to but excluding 180. |
| `outsideReverseFold` | The isolated pocket supports both outside and inside reverses. Valley fold across the centre of an open square, then use `pocket.packet` and `pocket.root` for a fold named `pocket`. Use `0.0001 ≤ angleDeg < 180`. |
| `sinkFold` | Use the same two perpendicular valley half folds as for a squash. Target the second fold’s `.flap`. Set `0 < at < 1` for the depth as a fraction of half the side length. The centre of the sheet tucks between the four covers. |
| `swivelFold` | Target an isolated valley half fold’s `.flap`. The swivel reopens that fold and pivots around its midpoint. Set `angleDeg` from 5 to 85 for the angle between the original spine and each new arm. |
| `squashFold` | Use two perpendicular valley half folds through the centre. Target the second fold’s `.flap`. |
| `spreadWings` | Target `bird.wings` with `0 < angleDeg ≤ 90`. Open the body before bending individual wings. |
| `openBody` | After spreading the wings, target `bird.body`. Give a positive `gapMm` within the available travel. The crane uses 6 mm. |
| `bendWing` | After `openBody`, target `wings.front` or `wings.back` for a spread named `wings`. Set `0 < at < 1` along the original wing from root to tip. Increase it on each wing separately. Choose a new absolute pitch `angleDeg` from 5 to 175 measured from upright (90 is horizontal). Up to 12 bends total. |
| `pleatedStar` | Start with a fresh square. Set `points` to 8 or 16 and `angleDeg` to the mean downward spoke angle from flat, from 1 to 65. |
| `miuraFold` | Start with a fresh square. Set integer `rows` and `columns` from 2 to 12, `0 < skew ≤ 1` and `0 < angleDeg < 90` for the tilt of the horizontal segments. |

### Layered packets

The [hammerhead](../examples/hammerhead.instructions.json) starts with two
offset ears. Its third pinch uses the current positions of two material points.

```json
{ "id": "third", "op": "packetEar", "center": [0.26072330470336313, 0.7392766952966369], "tip": "nw", "angleDeg": 156.59816098369242, "swing": "left", "layers": "all", "text": "Pinch the left point and lay it upwards." }
```

The fixed sector faces away from the tip. Its opening is `angleDeg` (95–165°).
Look from the tip towards the centre to choose `left` or `right`. All
four sectors need material. Every layer crossing a ray participates.
The native player uses the pose at the start of the pinch to replay it.

For a layered reverse, close the stack with a valley fold through the sheet
centre. On the next step select `close.packet` and `close.root` for a fold
named `close`. Supply the material `tip` at the outer end of the straight
spine and `at` as a fraction of the centre-to-tip distance. The [seahorse](../examples/seahorse.instructions.json)
uses an outside reverse and the shark uses an inside reverse. Both walls
must reach the crease. To nest another bend, use the previous reverse’s
`.tip` and `.headLine` references, the same material tip and a larger
`at`. Up to six bends can share the original spine, with angles from 1°
up to but excluding 180°. Crossing roots are unsupported.

### Four creases at one vertex

To try this example, add `"profile": "compound"` to the half-fold file
above and replace its only step with the object below. On a fresh square,
`vertexFold` coordinates four rays meeting at an interior `center`. List them counterclockwise. Each ray extends through its point to
the sheet edge. Pick a `fixed` point strictly inside the panel that should
stay still. Opposite sector angles must sum to 180°.

```json
{
  "id": "gather", "op": "vertexFold", "text": "Hold the west panel and lift the other three together.",
  "center": "center", "fixed": "west",
  "creases": [
    { "through": "nw", "direction": "valley" },
    { "through": "south", "direction": "valley", "angleDeg": 90 },
    { "through": "ne", "direction": "valley" },
    { "through": "north", "direction": "mountain", "angleDeg": 90 }
  ]
}
```

Give at least one target in the range 0.01° to 179.99° from flat. The
engine solves the other angles and checks additional targets within
0.00001°. This example turns the two diagonal rays about 109.47122°.
Incompatible assignments or targets fail at the authored step. Only a
checkpoint can follow. Contact checks use at least 33 sampled poses.

### Pockets and compound examples

On a two-wall pocket, either reverse accepts a material `tip` at one end
of the folded spine. For example, fold `south` to `north` and choose `east`,
or fold `sw` to `ne` and choose `se`. Both use the same `.packet` and `.root`
suffixes. Facing the fixed wall with the spine at the bottom, the right
end is the default. The root starts at the centre. Optional `at` moves it
a fraction of the way towards that tip, with `0 < at < 1`.

On a narrowed point, `insideReverseFold` accepts an optional `at` measured
along the original half-diagonal from the centre. Use `0.35 ≤ at < 1` and
increase it on each side. The default is 0.35 for the first bend and 0.825
thereafter. Set later positions explicitly to keep them increasing.
See the [dragon](../examples/dragon.instructions.json) for both kinds of bend.

The [star](../examples/star.instructions.json) expands into 12 rim folds,
a fold and release per diameter, then one collapse. The
[Miura grid](../examples/miura.instructions.json) expands into
`2 × (rows + columns) − 3` motions. Its `skew` is the horizontal offset
per row divided by row height. Keep `skew × columns < 2 × rows` and
`skew × tan(angleDeg) < 1` using degrees. Only checkpoints may follow
either collapse.

The angle and gap limits are necessary conditions. Geometry and contact
checks can still reject a move. Start with the [bird base](../examples/bird.instructions.json)
or [crane](../examples/crane.instructions.json) to see the required order.
The crane expands 11 authored steps into 32 motions.

## Example files

The [Christmas collection](README.md#christmas-collection) links five
more sources by difficulty. Look at the stocking for an unfolded guide
crease and the tree for exposed pleats on both sides.

Save a single-sheet source as `examples/<file>.instructions.json`. For an
assembly, use `examples/<file>.assembly.json` and set `"assembly": true`
in its catalogue row. For example, the pinwheel entry in
[library.json](../examples/library.json) is

```json
{ "file": "pinwheel", "group": "Advanced", "assembly": true }
```

Register each source exactly once. Choose a group
of `Models`, `Advanced`, `Practice` or `Christmas`. The Christmas collection uses
`level` from 1 to 5. Set `diamond` to `true` to display the sheet with
the original northeast corner at the top. This rotates the camera by 45°
and leaves UVs and saved geometry unchanged. The viewer recognises these
built-in lessons on reopen by title and step IDs. Rebuild with `npm run viewer`.

| Lesson | What to inspect |
| --- | --- |
| [Half fold](../examples/half.instructions.json) | A single point-to-point fold |
| [Two diagonals](../examples/diagonals.instructions.json) | Checkpoint, inverse, turnover and a retained crease |
| [Envelope](../examples/envelope.instructions.json) | Four corner folds and reopening the final flap |
| [Dog face](../examples/dog.instructions.json) | A named tip and an exposed layer |
| [Sailboat](../examples/boat.instructions.json) | Two sails and a tucked hull |
| [Strawberry cone](../examples/cone.instructions.json) | A kite fold with a contrasting scoop |
| [Fox cub](../examples/fox.instructions.json) | An angled pair of ears folded behind the face |
| [Spring tulip](../examples/tulip.instructions.json) | A single exposed petal and matching side folds |
| [Colour pencil](../examples/pencil.instructions.json) | Two turnovers with repeated narrowing |
| [Jumping frog](../examples/frog.instructions.json) | Waterbomb base, four exposed legs and a return pleat |
| [Butterfly](../examples/butterfly.instructions.json) | Two layered wings turning on separate angled creases |
| [Paper heart](../examples/heart.instructions.json) | Symmetric folds using material coordinates |
| [Inside reverse](../examples/reverse.instructions.json) | Isolated pocket and root |
| [Squash fold](../examples/squash.instructions.json) | A quarter-sheet pocket |
| [Bird base](../examples/bird.instructions.json) | Two petal folds separated by a turnover |
| [Traditional crane](../examples/crane.instructions.json) | Attached packets, wings and body opening |

For diagnostic codes and export choices, see [Compile and replay](engine.md).
