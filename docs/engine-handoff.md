# Engine handoff — making folds reusable

The library grew from 22 lessons at `6ef03bd` to 25 with the butterfly,
jumping frog and pinwheel. See [milestone results](../PROGRESS.md#reusable-folds-and-assemblies)
for the supported scope and [verification](../PROGRESS.md#verification)
for the test results.

**Priority** · Give lesson authors more ways to combine folds before expanding
the library again. The goal is to build a new model by writing instructions
and registering the lesson, without changing TypeScript for each new silhouette.

## Why the models feel similar

The [crane](../examples/crane.instructions.json) and
[Ember dragon](../examples/dragon.instructions.json) share their first 27
motions through the narrowed bird base. The dragon adds intricate reverses
and wing bends, but inherits the same arrangement of points and wings.
Changing the paper finish or layer spacing leaves that structure intact.

The [Solstice star](../examples/star.instructions.json) and
[Miura tessellation](../examples/miura.instructions.json) do produce distinct
shapes. Each needed a dedicated collapse mechanism. Both must start on a fresh
sheet, and only checkpoints can follow the collapse. An author cannot use
the star as the first stage of a flower and then shape individual petals.

## Where authors run into limits

| Capability | Current behaviour | What more flexibility would allow |
| --- | --- | --- |
| Fold angle | Core `fold` turns 180°. A relative `hinge` reuses a reopened fold. | Create a new crease directly in a raised panel. |
| Flap selection | A hinge reuses the whole moving region from a named fold. Recipes still require specific targets. | Return to a particular leg, feather or claw after other folds. |
| Reverse folds | Supported on an isolated pocket or, for inside reverses, the narrowed bird points. | Shape a trunk, head or tail on other bases. |
| Traditional techniques | Squash and petal folds expect particular setups. Sink, rabbit-ear and swivel folds work on specific pockets or free corners. | Form extra points, recesses and branches for insects or antlers. |
| Bases | The frog lesson shapes a waterbomb base. The ornament repeats a kite base. Fish and frog bases have geometry tests. | Develop full lessons that continue shaping the fish and frog bases. |
| Further folding in 3D | After wing spreading, the compiler permits only body opening, wing bends and checkpoints. | Shape another part while keeping earlier folds raised. |
| Coordinated creases | Authors can constrain four creases meeting at one vertex. | Link multiple interacting vertices. |
| Multiple sheets | Assemblies align edges and insert tabs between flat layers. | Create curved locks and closed polyhedra. |

## Milestones and remaining limits

### 1. Give authors control over a single hinge

The [partial hinge](authoring.md#partial-hinges) takes a reopened fold’s
`.flap` and `.crease`, a direction and an angle relative to the current pose.
The original `fold` still promises to land on its `to` point.

The [hinge tests](../tests/hinge.test.mjs) raise the left quarter of a square
60° and the right quarter 35°, then reopen the right strip. They check the
fixed centre, angled and subdivided creases, a corner on a raised panel,
reverse scrubbing and saved replay. The butterfly uses only core operations
and leaves its wings 19° and 27° above the body.

Prepare creases before raising flaps. New flat folds and turnovers require
undoing the partial turns first. Separating overlapping tilted layers and
adding hinges after a coupled motion remain unsupported.

### 2. Reuse traditional techniques across bases

The [authoring guide](authoring.md#compound-moves) covers the four additional
bases and the supported pocket, sink, swivel, rabbit-ear and petal setups.
The [pocket tests](../tests/pocket.test.mjs) use the same reverse on rectangular
and triangular pockets. The [base tests](../tests/bases.test.mjs) check the
two rabbit ears of a fish base and all four petals of a frog base.
The jumping frog starts from the waterbomb and tests foot placement without
simulating a jump. Arbitrary buried pockets remain outside this subset.

### 3. Support coordinated 3D collapse

The [four-crease operation](authoring.md#four-creases-at-one-vertex)
solves a single flat-foldable vertex analytically. It checks the fixed
sector, all four directions and any supplied angle constraints. Star and
Miura remain separate reference mechanisms. General networks with multiple
interacting vertices and continuous collision certification remain open.

### 4. Assemble multiple sheets

[Assemblies](assembly.md) keep a separate pose and material identity per
sheet. Copies share their unit’s saved folding history. The [assembly tests](../tests/assembly.test.mjs)
cover a [two-sheet tuck](assembly.md#try-a-two-sheet-tuck), a right-angle
edge join and the [eight-kite pinwheel](../examples/pinwheel.assembly.json).
An overturned pocket requires the opposite order of `between` anchors.
Check the rotated `layerAxis` when debugging coincident faces. The viewer saves and reopens both single-sheet
and assembly lessons. Contact checks sample the insertion path. Edge joins
align the paper without fastening it, and tucks model layer order without
friction or load testing.

## Implementation notes for the next contributor

| Start here | What to check |
| --- | --- |
| [Schema](../schema/instructions.schema.json), [source types](../src/source.ts), [compiler](../src/index.ts) | Keep syntax, validation and sequencing rules aligned. Reject unsupported combinations explicitly. |
| [Engine](../src/engine.ts), [material chart](../src/chart.ts), [references](../src/references.ts) | Core folds currently construct an axis in the sheet plane. Keep material identities separate even when two points coincide in space. |
| [Player](../src/player.ts), [saved lesson reader](../src/saved.ts) | Hinges accept signed partial turns. Rigid turns still require ±180°. Keep the diagonal fixture stable and check export compatibility. |
| [Pockets](../src/pocket.ts), [fan](../src/fan.ts), [four-crease solver](../src/radial.ts) | Check the starting layers, fixed material and angle constraints before extending a recipe. |
| [Assembly schema](../schema/assembly.schema.json), [placement](../src/assembly.ts), [viewer timeline](../viewer/timeline.ts) | Keep indices local to each sheet. Rotate layer order with the unit and recheck joins when opening saved files. |
| [Checks](../src/check.ts), [contacts](../src/contact.ts), [advanced tests](../tests/advanced.test.mjs) | Test intermediate poses, stationary regions, layer order and replay. Keep viewer spacing and thickness out of physical geometry. |

Run `npm test` and `npm run test:viewer` from the repository root. Follow
[AGENTS.md](../AGENTS.md) for setup and fixture rules. The separate
`npm run test:limits` suite tracks two known gaps, continuous contact
certification and coupled export to Fold Studio.

## Longer-term acceptance test

The goal is to build all six models with the published instruction set.
Two have executable lessons. The remaining rows identify proposed checks
for future lessons. Record the first unsupported operation and its step ID
when a new model exposes a gap.

| Model | Status | What to check |
| --- | --- | --- |
| [Butterfly](../examples/butterfly.instructions.json) | In the library | Raising the second wing keeps the first wing fixed. |
| [Jumping frog](../examples/frog.instructions.json) | In the library | The return pleat moves the rear packet while the forelegs stay spread. |
| Elephant | Open | Form four independent legs and bend several segments of the trunk. |
| Rose | Open | Shape petals after the central collapse. |
| Stag | Open | Branch the antlers and return to individual tips. |
| Ornamental box | Open | Raise walls, close corners and preserve the three-dimensional shape. |
