# Engine handoff — making folds reusable

**Baseline** · `engine/typescript` at `6ef03bd`, with 22 lessons. The roadmap
below is a proposal. The [authoring guide](authoring.md) documents what works today.

**Priority** · Give lesson authors more ways to combine folds before expanding
the library again. The goal is to build a new model by writing instructions
and registering the lesson, without changing TypeScript for each new silhouette.

**Progress** · The [butterfly](../examples/butterfly.instructions.json) now
demonstrates the first milestone. The [jumping frog](../examples/frog.instructions.json) now tests the waterbomb base and return pleat.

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
| Bases | The main reusable sequence runs from square base to bird base. | Combine the new waterbomb, frog, fish and kite bases with further shaping. |
| Further folding in 3D | After wing spreading, the compiler permits only body opening, wing bends and checkpoints. | Shape another part while keeping earlier folds raised. |
| Coordinated creases | Each supported collapse has its own motion equations. | Describe several creases that must move together without stretching the sheet. |
| Multiple sheets | A lesson starts with one square. | Assemble interlocking units and kusudama. |

## Proposed development order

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

Keep the existing star and Miura mechanisms as reference cases. Begin with
a small connected crease pattern. Specify mountain and valley assignments,
fixed panels and target angles. Preserve edge lengths and shared vertices
throughout playback. Report an unsatisfied constraint or failure to converge
at the authored step. Improve collision checks as folds become denser.
Contact checks today are sampled and can miss collisions between samples.

### 4. Assemble multiple sheets

Give each sheet its own material identity, pose and fold history. Define how
units align, interlock and contact each other. Test two identical units
first, then a modular ornament. Keep single-sheet lessons working unchanged.

## Implementation notes for the next contributor

| Start here | What to check |
| --- | --- |
| [Schema](../schema/instructions.schema.json), [source types](../src/source.ts), [compiler](../src/index.ts) | Keep syntax, validation and sequencing rules aligned. Reject unsupported combinations explicitly. |
| [Engine](../src/engine.ts), [material chart](../src/chart.ts), [references](../src/references.ts) | Core folds currently construct an axis in the sheet plane. Keep material identities separate even when two points coincide in space. |
| [Player](../src/player.ts), [saved lesson reader](../src/saved.ts) | Hinges accept signed partial turns. Rigid turns still require ±180°. Keep the diagonal fixture stable and check export compatibility. |
| [Checks](../src/check.ts), [contacts](../src/contact.ts), [advanced tests](../tests/advanced.test.mjs) | Test intermediate poses, stationary regions, layer order and replay. Keep viewer spacing and thickness out of physical geometry. |

Run `npm test` and `npm run test:viewer` from the repository root. Follow
[AGENTS.md](../AGENTS.md) for setup and fixture rules. The separate
`npm run test:limits` suite tracks two known gaps, continuous contact
certification and coupled export to Fold Studio.

## Longer-term acceptance test

Can a lesson author build a four-legged elephant with a segmented curved
trunk, a jumping frog, an independently winged butterfly, a blooming rose,
a stag with branching antlers and a three-dimensional ornamental box using
the same published instruction set? Record each missing operation against
the model and step that exposed it. Use those gaps to prioritise engine work.
