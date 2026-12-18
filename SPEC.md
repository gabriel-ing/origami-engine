# Origami Engine
## Fold instruction language and compiler · Draft 0.1

**Decision for review** · Authors describe moves on a sheet of paper. A compiler resolves the moves into a timed lesson that the offline viewer can replay from any step. Difficult geometry belongs in versioned, reusable recipes. A model author should be able to write a second crane without specifying a single triangle.

**Status** · This draft describes both implemented behaviour and design targets. The TypeScript compiler supports general flat folds, partial hinges and constrained compound recipes. The offline viewer replays 24 single-sheet examples and one [multi-sheet assembly](docs/assembly.md). Rigid and hinge motions can use Fold Studio output. Coupled motions require the native evaluator. Contact checks are sampled. See the [authoring guide](docs/authoring.md) and [compiler reference](docs/engine.md) for current support.

### 1. What an author writes

A complete source file is UTF-8 JSON. The following five steps exercise the key distinction between a place on the original sheet and a position on screen.

```json
{
  "format": "fold-instructions",
  "version": "0.1",
  "title": "Two diagonals",
  "sheet": { "sizeMm": 150, "outside": "#B96851", "inside": "#F4F1E8", "up": "inside" },
  "steps": [
    { "id": "first", "op": "fold", "from": "nw", "to": "se", "text": "Bring the upper-left corner to the lower-right corner." },
    { "id": "check", "op": "checkpoint", "text": "Check that the two corners meet and the coloured side faces up." },
    { "id": "release", "op": "unfold", "of": "first", "text": "Open the sheet and keep the crease." },
    { "id": "flip", "op": "turnOver", "axis": "y", "text": "Turn the sheet over from left to right." },
    { "id": "second", "op": "fold", "from": "ne", "to": "sw", "text": "Bring the corner now at the upper left to the lower right." }
  ]
}
```

After the turnover, the original **ne** corner appears at the upper left. Its name stays the same. The compiler tracks that point through every fold, even when it shares a position with another corner.

| File | Audience | Contents |
|---|---|---|
| `*.instructions.json` | Author | Named moves, sheet, colours, teaching text |
| `*.fold.json` | Fold Studio | Resolved meshes, operations, layer hints and timed instruction ranges |
| `*.engine.json` | Native viewer | Resolved lesson with coupled mechanisms |
| `*.assembly.json` | Author and native viewer | Unit sources or resolved unit lessons plus ordered placements. Check `format` to distinguish them |
| `*.report.json` | Author and test suite | Compile or replay checks and sampled coverage |

The source is authoritative. A player must be able to use the resolved lesson without the source, a network connection or access to the recipe library. A bare crease pattern does not determine a lesson timeline.

### 2. Source contract

The companion [JSON Schema](schema/instructions.schema.json) defines syntax. The semantic rules below also apply. Reject duplicate keys, non-finite values, unknown operations, unknown fields and unsupported versions. The source contains no executable expressions or external references. Each `fold-instructions` document describes one square sheet in one language with 1–500 authored steps. A separate [assembly schema](schema/assembly.schema.json) combines these documents into units and placements.

| Field | Meaning |
|---|---|
| `format`, `version` | Exactly `fold-instructions` and the string `0.1` |
| `profile` | Defaults to `core`. Only `compound` admits the recipe calls in §5 |
| `title` | Lesson title |
| `sheet.sizeMm` | Side length from 1 through 10,000 millimetres |
| `sheet.outside`, `sheet.inside` | Independent sRGB colours in six-digit hex. They may be identical |
| `sheet.up` | Original upper surface, either `inside` or `outside` |
| `steps[].id` | Unique, case-sensitive, stable name starting with a lower-case ASCII letter. Up to 48 letters, digits or underscores |
| `steps[].op`, `steps[].text` | Operation and non-empty learner instruction. Geometry never depends on prose |
| `steps[].title` | Optional learner heading. Default to a short operation name |
| `steps[].durationMs` | Optional motion time, 1,400–60,000 ms, default 2,200. Omit on checkpoints |

Use strict version matching for 0.x. A compiler must reject an unsupported profile before solving. A change to recipe geometry or output names requires a new recipe revision. Record the selected revisions in the build report so an old lesson can be reproduced. Future visual editors and language bindings should write the same source format.

### 3. Addressing paper

**Material coordinates** · Use `[u,v]` in the original sheet, both in [0,1]. Right increases u and up increases v. For side length S, the initial world position in millimetres is `[(u−0.5)S, (v−0.5)S, 0]`. World axes form a right-handed frame. +Z faces the learner in the initial top view. Camera orbit, zoom and the player's inspection flip never change instructions.

| Built-in | Material position |
|---|---|
| `sw`, `se`, `ne`, `nw` | [0,0], [1,0], [1,1], [0,1] respectively |
| `south`, `east`, `north`, `west` | [0.5,0], [1,0.5], [0.5,1], [0,0.5] |
| `center` | [0.5,0.5] |

**Names** · Built-ins are reserved. A step produces typed references named `stepId.output`. A bare step ID is allowed only where a step or its primary result is expected. Resolve against previously completed steps in the current state. No forward references, nearest-point guessing or selection by screen coordinates.

| Type | Stored identity | Resolution after a split |
|---|---|---|
| Point | Material UV, plus a face seed if needed | Locate the containing UV triangle and interpolate its current position |
| Crease | Ordered material segments and their assignment | Subdivide each segment at new material vertices, retaining order |
| Flap | Material region, seed and limiting hinges | Follow its surviving descendant faces and connectivity |
| Packet | Ordered collection of flaps | Re-evaluate accessible surfaces in each overlap region |
| Pair | Two named members with a declared order | Resolve both independently and reject missing members |

A vertex shared across faces must have one physical position. Two material points that meet after folding retain distinct identities. If a location belongs to multiple plausible flaps, fail with the candidates and the name of a resolving point or region. A turnover changes visibility, never the meaning of `base.front`. Unfolding removes the fold from the active stack. A later `hinge` can still reference its original moving material and retained crease.

### 4. Core operations

A `fold` starts and ends flat. A `hinge` can leave a flap raised. While a partial hinge is active, only `hinge`, `unfold` and `checkpoint` may follow. Every step begins from the previous endpoint. No hidden cuts, welds between unrelated points or synthetic thickness are permitted.

#### fold

Required fields are `from` and `to` points. Optional `direction` defaults to `valley`, with `mountain` as the alternative. Optional `layers` defaults to `all` and also accepts `exposed` or `previous`. A fold turns through 180°. Partial progress is a playback control.

1. Resolve current positions P and Q in the working plane. Reject coincident points. Q is a target location captured before movement.
2. Construct the perpendicular bisector through (P + Q)/2. The moving side contains P. For example, moving `east` to `west` folds the right half onto the left along the vertical centre line.
3. Split intersected polygons in world space and interpolate UV using the same edge parameter. Reuse intersections on shared material edges. Retain distinct indices on coincident sheets of the stack. An existing compatible seam can be reused.
4. For `all`, select every panel on the moving side. For `exposed`, use the panel incident to the source material point on the accessible side. Traverse connected faces across off-axis attachments. For `previous`, intersect the moving side with the material moved by the preceding active fold. The result must contain the `from` point. See the [return pleat](examples/frog.instructions.json). Fail if this would tear the sheet, select a trapped layer, or produce multiple eligible components.
5. Keep the other panels fixed. Rotate the selected packet about the line, choosing the sign so a valley rises toward +Z and a mountain moves away. The point P must arrive at Q within tolerance. Any shared point between moving and fixed regions must lie on the hinge.
6. Reverse the moving order on landing. Insert the packet above the stationary stack for a valley and below for a mountain. Record the crease assignment relative to the original A side of each affected sheet region. A valley viewed from B is a mountain viewed from A.

Outputs are `id.crease`, `id.flap` and `id.tip`. The last denotes the original `from` material point. A compound recipe can use the same primitive internally with explicitly bound packets.

#### hinge

Pair `target: "left.flap"` with `crease: "left.crease"` from an earlier
fold named `left` that has been reopened. Track the moving material through
later cuts and transport its directed crease into the current pose.
Rotate by a relative `angleDeg` in (0, 180) with `direction` set to `valley`
or `mountain`. Reject a bent or ambiguous attachment, a trapped flap or a
turn that reaches a closed fold. Preserve layer order and all fixed vertices.
See [Partial hinges](docs/authoring.md#partial-hinges) for sequencing.

#### unfold

`of` names the most recent active fold or hinge. Checkpoints do not affect this selection. Replay its inverse, restoring the exact prior pose and packet order while retaining established crease marks and material subdivisions. Reject an intervening turnover or active dependent operation in 0.1. Reversing a playback slider alone never creates a new instruction.

#### turnOver

`axis` is `x` or `y`. Rotate the entire model 180° about the selected world axis through the centre of its current bounding box. Use a right-handed positive rotation. X swaps near and far, Y swaps left and right. Rotate the stack normal with the model. If the output normal is renormalised to +Z after the turn, simultaneously negate all ranks. Never add a crease.

#### checkpoint

Keep the preceding pose, paper sides, crease history and ordering. Emit an instructional step with zero runs. A first-step checkpoint is invalid in the current player. Manual playback waits for acknowledgement. Continuous playback may apply the player's reading pause.

### 5. Compound operations

The [crane example](examples/crane.instructions.json) compiles 11 authored calls into 32 native motions. The following table describes the recipe contract. The current implementation supports [specific starting shapes and targets](docs/authoring.md#compound-moves).

| Operation | Inputs and preconditions | Required outputs and behaviour |
|---|---|---|
| `kiteBase` | Fresh square | Bring the left and bottom edges to the southwest–northeast diagonal |
| `waterbombBase` | Fresh square | Fold and reopen three guides, then collapse to a double triangle |
| `rabbitEar` | Free corner named by `tip` on an open square or opposite a previous ear | Pinch one triangular half while holding the other half fixed |
| `fishBase` | Fresh square | Combine southwest and northeast rabbit ears |
| `fanBase` | Fresh square | Gather eight paired walls and expose four cardinal tips |
| `closeFan` | Gathered fan with all four tips lifted | Flatten the walls together |
| `frogBase` | Fresh square | Gather the fan, lift four petals and close the fan |
| `vertexFold` | Fresh square, interior `center`, `fixed` panel point and four counterclockwise rays | Solve the [flat-foldable vertex](docs/authoring.md#four-creases-at-one-vertex) with all four directions and at least one angle specified. Only checkpoints may follow |
| `squareBase` | Open square, inside up | Establish the diagonal and straight precreases. Collapse both pockets together. Return a base with `front` and `back` flaps and a closed far point |
| `petalFold` | Square-base flap or unused fan tip as `target` | On the square base, establish and release the guides before lifting the petal. On a fan, lift one of the four edge tips. Each target can be used once |
| `narrowPoints` | A base with both petals completed, first side uppermost | Narrow both sides and restore the starting orientation. Return `left`, `right`, `leftRoot`, `rightRoot`, `wings` and `body` |
| `insideReverseFold` | Isolated pocket or narrowed bird point, matching root, `angleDeg` and optional `at`. A pocket also accepts `tip` | Open a pocket, invert the point and close it inside. Return the resulting `tip` packet and, where defined by the recipe, `headLine` |
| `outsideReverseFold` | Isolated pocket, matching root, `angleDeg` and optional `tip` and `at` | Invert the point on the outside of the pocket |
| `sinkFold` | Second flap after perpendicular valley half folds, depth fraction `at` | Invert the closed point between four covers |
| `swivelFold` | Isolated valley half fold’s flap, `angleDeg` from 5° to 85° | Reopen the flap and pivot about the spine midpoint |
| `squashFold` | Second flap after perpendicular valley half folds | Open the pocket and flatten the rim along its guide |
| `spreadWings` | Ordered wing pair and `angleDeg` | Rotate each wing outwards by the specified angle from its closed pose. Preserve its internal packet order and the body attachment. Return `front` and `back` wing targets |
| `openBody` | Body region and positive `gapMm` | Increase the distance between the recipe's two wing-root landmarks to the requested final separation. Keep neck and tail supported |
| `bendWing` | One spread wing after opening the body, span fraction `at` and absolute pitch `angleDeg` | Hinge the outer section while keeping the opposite wing fixed. Work outwards on each side |
| `pleatedStar` | Fresh square, `points` and `angleDeg` | Fold the rim behind, precrease the diameters and collapse alternating radial pleats together |
| `miuraFold` | Fresh square, `rows`, `columns`, `skew` and `angleDeg` | Precrease the zigzags through the pleated strip, reopen it and collapse the grid with rigid panels |

Angle bounds depend on the operation. The recipe determines the moving side. For `vertexFold`, the author specifies a direction for each ray. For a reverse fold the angle measures change in the root-to-tip direction in the packet's local profile plane. Constrain the direction, the root crease and the landing region together. Some angle and crease combinations have no solution. Reject them and identify the conflicting constraints. Do not silently move the crease.

**Recipe contract** · A versioned recipe declares typed inputs, required state, material landmarks, ordered substeps, moving and fixed regions, permitted contacts, solver constraints, outputs and measurable postconditions. The author selects a recipe. The recipe writer supplies the geometry. For example, the location of `neck.headLine` must come from a documented neck construction with a tested proportion. The word “neck” alone cannot determine it.

**Teaching expansion** · A short author call can produce several visible instructions. Each child gets a deterministic local name such as `first.lift`, its own teaching text and a playback range. Retain the parent ID in a source map. Parent text introduces the move. The current recipes divide an explicit duration evenly, assigning any remaining milliseconds to the first steps. Reject a total too short for the player's per-step minimum. Emit at most 500 visible instructions after expansion.

#### Acceptance case for an inside reverse fold

| Phase | Required observation | Invalid shortcut |
|---|---|---|
| Bind | A tip, two pocket walls and the root hinges are unambiguous | Choose the nearest visible triangle |
| Open | Both walls separate around their existing attachments | Push the walls apart by stretching edges |
| Invert | The tip passes through the pocket opening as the root and side creases change dihedral | Pass through a wall or change only the layer ranks |
| Close | The new point sits between the walls and its direction meets the requested angle | Hide the old flap or swap pigments |

Run contact checks across the full motion, including the open-to-invert transition. The closed pose alone cannot establish that the move succeeded.

### 6. Compiler pipeline

1. **Parse and validate.** Validate the schema, references, profile, finite values, recipe revisions and expansion budget. Keep the source path of every derived operation.
2. **Resolve a step.** Work on a copy of the material mesh, current positions, named regions, crease history and local stack orders. Commit the copy only after the step passes.
3. **Plan motion.** Use exact rigid rotations for single hinges and whole-sheet turns. For coupled motions, partition the movement into phases with explicit constraints. Start each solve from the previous valid pose and subdivide intervals that fail.
4. **Solve constraints.** Pin stationary panels and shared seams. Preserve the original edge lengths and rigid-panel diagonals. Solve the remaining joint and target errors, checking triangle orientation, fold limits and permitted contact. A solver may use damped least squares. It must report non-convergence instead of returning a plausible-looking pose.
5. **Check playback.** Sample the actual exported interpolation at endpoints, key poses, interior points and contact events. Refine intervals until the required tolerances hold or report failure. Check material continuity across mesh changes.
6. **Emit.** Write the player file, manifest of recipe versions, source map and validation report. Use stable tie-breaking, deterministic IDs and finite numbers. On error, leave the last successful build untouched.

The TypeScript implementation builds a fresh engine for each call. It uses analytic motions for supported mechanisms and adaptively samples the exported evaluator. It returns a lesson and a report with recipe revisions, a source map and metrics. Continuous contact certification remains a design target.

### 7. Paper identity and layer visibility

A sheet has two immutable material surfaces. At time zero, A faces +Z and B faces −Z. If `up` is `inside`, B carries the outside pigment. Set `metadata.materialOutside` to that letter. Store the outside hex in `sheets[0].front.color` and the inside hex in `sheets[0].back.color` for Fold Studio. For a face whose UV winding is negative, exchange which geometric skin represents A and B. Turning a camera or a folded panel never changes the stored pigment.

Track **which panel lies above which** only in regions of positive-area overlap. Adjacent pieces of one panel may share a rank. Split a region if its ordering changes across a boundary. Reject cycles or unresolved ties on overlapping panels. Emit an axis and one rank per face when the order can be represented by the player. If it cannot, subdivide the representation or fail with `E_LAYER_ENCODING`. A whole-sheet turn preserves the vector represented by each signed rank under rotation.

The player can add thickness, edge strokes, shadows and adjustable spacing. These are visual aids. They must never enter the material geometry, affect a contact test or alter the next operation. A user changing either colour overrides only that pigment. Simultaneous two-colour and same-colour tests are required because a single colour can conceal winding errors.

### 8. Geometry and contact checks

Initial targets below are proposed compiler acceptance thresholds. S is the sheet side in millimetres. Always report measured maxima and their step IDs.

| Invariant | Proposed acceptance test |
|---|---|
| Edge lengths and rigid panel diagonals | Maximum relative deviation ≤ 0.00001. Reject degenerate rest edges |
| Shared seam and step boundary | Gap ≤ 0.000001 × S, including material points newly inserted on old triangles |
| Target and hinge location | Residual ≤ 0.00001 × S |
| Requested angle | Absolute residual ≤ 0.1° |
| Material coverage | No holes or overlapping UV interiors, total relative area error ≤ 0.000001 |
| Packet order | No conflicting relations, missing ranks on contacts or rank flips during a rigid turn |

**Contact model** · The physical model has zero thickness. Shared seams, isolated touches and ordered coplanar overlaps are valid. A transverse intersection through a panel interior, a layer passing through a closed wall, or a rank exchange without separation is invalid. Exclude only the actual shared seam from a neighbour test. Neighbouring triangles can still intersect elsewhere.

**Validation levels** · Report `unchecked`, `sampled` or `continuous` for contact independently of metric checks. A sampled pass must list the tested times and cannot claim continuous coverage. For continuous validation, bound swept triangle pairs, conservatively test vertex–face and edge–edge events along the actual trajectories and resolve coplanar intervals using the layer relations. A conservative bound that cannot be resolved within the budget yields `indeterminate`, never a pass. Strict builds fail on an indeterminate interval. Collision resolution and paper elasticity are outside 0.1.

### 9. Playback formats

#### Fold Studio output

The compatibility target is the single-sheet reader in Fold Studio at revision `c884783`. The [working example](examples/diagonals.fold.json) is a complete output fixture. This draft targets the subset consumed by that reader. It makes no claim of full conformance to another specification.

| Player record | Required mapping |
|---|---|
| Document | `format: "fold-spec"`, `specVersion: "1.0.0-draft.1"`, one sheet, metadata, geometry and instructions |
| Mesh | Stable mesh ID, sheet ID, vertices with original centred `uvMm`, faces with material vertex indices. Preserve shared indices within each operation |
| Hinge | `startPositionsMm`, two-point `axisMm`, signed `angleDeg`, moving face IDs, start/end hints, crease segments in material space |
| Rigid | Whole-mesh axis and rotation, optional translation, stack axis carried with the model |
| Sampled (future target) | Increasing keys from 0 to 1, shared `positionsMm` and layer hints at each key. Use linear input interpolation and check the player's constraint projection |
| Instruction | Stable ID, localised title and body, ordered runs referencing an operation and a range 0 ≤ from ≤ to ≤ 1. Empty runs hold the previous pose |

Remeshing is permitted only at an operation boundary. Compare both charts at the union of their material vertices and intersections of material edges. For a multi-run instruction, crease visibility must follow the instant each fold is established. Until the target player handles intermediate marks, split such runs into separate teaching steps. Respect the current importer limits of 12,000,000 bytes, 500 steps, 2,000 vertices and 3,000 faces per mesh. Non-rigid sampled solves have a tighter limit of 500 vertices.

#### Native assemblies

An `assembly-instructions` source defines reusable units and an ordered list
of parts. Compile each unit once, rotate each copy and align material
anchors using `origin`, `edge` or `tuck`. A resolved `origami-assembly` stores
the unit lessons and part instructions. Reopening rechecks the units and
recomputes the placements. The native player samples the incoming sheet’s
translation while earlier parts stay fixed. See [assembly constraints and
examples](docs/assembly.md). A strict `.fold.json` destination rejects assemblies.

### 10. Errors and verification

A full compiler returns a non-zero exit code and a structured diagnostic for invalid input. The first actionable error should name the authored step, offending reference, failure time if applicable and a repair the author can make.

```json
{
  "severity": "error",
  "code": "E_TRAPPED",
  "step": "neck",
  "path": "/steps/6/target",
  "phase": "invert",
  "progress": 0.42,
  "message": "The tip reaches the back wall before the pocket opens.",
  "suggestion": "Open the pocket further or choose a shallower target angle."
}
```

| Code | Meaning |
|---|---|
| `E_SCHEMA`, `E_ID`, `E_REF` | Invalid input, duplicate or reserved ID, missing or wrong-type reference |
| `E_AMBIGUOUS`, `E_TRAPPED` | Multiple eligible flaps or an inaccessible packet |
| `E_COINCIDENT`, `E_NO_POSE`, `E_UNDO` | Zero-length move, initial checkpoint or invalid inverse |
| `E_STRAIN`, `E_SEAM`, `E_TARGET` | Metric violation, broken attachment or unreachable target |
| `E_CONTACT`, `E_INDETERMINATE` | Illegal intersection or insufficient evidence to certify a path |
| `E_LAYER_CYCLE`, `E_LAYER_ENCODING` | Contradictory local order or order unrepresentable by this player |
| `E_UNSUPPORTED_PROFILE`, `E_SUBSET`, `E_OUTPUT` | Unsupported profile, unsupported move or invalid destination |
| `E_LESSON` | Invalid or unsupported saved lesson |

**Regression fixtures** · Compile the two-diagonal example twice and compare results. Replay forwards and backwards. Check the stationary seam, corner positions, retained first crease, the face visible after turning, and the second landing. Add crossed precreases, an exposed flap over a trapped flap, a deliberate layer cycle and a penetrating motion whose endpoints look valid. For the crane, check both square-base pockets, two petal folds, neck and tail separation, the beak and both wings from each side. Compare against geometric invariants and rendered material regions, never a screenshot alone.

### 11. Original implementation plan

| Milestone | Exit condition |
|---|---|
| 0 · Prove the interface | The small diagonal prototype builds a five-step lesson that the current player imports. Included here |
| 1 · General flat folds | Arbitrary point alignment, layer selection, split history and inverses reproduce a half fold, envelope and dog face |
| 2 · Reusable bases | Square and bird bases compile without model-specific vertex indices. Both sides pass material and rank tests through turnovers |
| 3 · Coupled motion | A reverse fold and a body opening meet the phase postconditions. Deliberate intersections fail with reproducible diagnostics |
| 4 · Author the crane | The short crane source generates a usable teaching sequence. No hand-edited positions, hard-coded crane branch in the player or unreported approximations |

The engine now supports isolated reverse folds and constrained packet inversions in the crane. Coupled output uses the native format. See [implementation history](PROGRESS.md) for current limitations and the roadmap.
