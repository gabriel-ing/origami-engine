# Engine handoff — making folds reusable

**Baseline** · `engine/typescript` at `6ef03bd`, with 22 lessons. The roadmap
below is a proposal. The [authoring guide](authoring.md) documents what works today.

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
| Fold angle | Core `fold` brings one point onto another with a 180° turn. Selected recipes accept other angles. | Stop partway to raise an ear, petal or box wall. |
| Flap selection | A core fold moves all eligible layers or one exposed connected flap. Named wing targets belong to a specific recipe. | Return to a particular leg, feather or claw after other folds. |
| Reverse folds | Supported on an isolated pocket or, for inside reverses, the narrowed bird points. | Shape a trunk, head or tail on other bases. |
| Traditional techniques | Squash and petal folds expect particular setups. Sink, rabbit-ear and swivel folds have no reusable operations. | Form extra points, recesses and branches for insects or antlers. |
| Bases | The main reusable sequence runs from square base to bird base. | Start from waterbomb, frog, fish and kite bases. |
| Further folding in 3D | After wing spreading, the compiler permits only body opening, wing bends and checkpoints. | Shape another part while keeping earlier folds raised. |
| Coordinated creases | Each supported collapse has its own motion equations. | Describe several creases that must move together without stretching the sheet. |
| Multiple sheets | A lesson starts with one square. | Assemble interlocking units and kusudama. |

## Proposed development order

### 1. Give authors control over a single hinge

Start with **two independently raised flaps**. Precrease a square at one
quarter and three quarters of its width, reopening each fold. Raise the
left strip 60° and the right strip 35° toward the viewer. Reopen the right
strip while the left remains raised. This small test isolates the missing
behaviour without requiring a general solver.

- Preserve the existing `fold` contract. Its `to` point is a promised landing
  position, which a partial turn would miss. A separate hinge instruction
  could take a named crease, moving flap, direction and angle. Define whether
  the angle is relative to the current pose before committing to syntax.
- Track flap identity through later subdivisions. Resolve the crease in the
  current 3D pose and check that it still forms a straight, attached hinge.
  Reject ambiguous selections, trapped layers and moves that would tear a seam.
- Measure both angles, check the fixed centre strip and sample the left flap
  throughout the right flap's motion. Save, reopen and scrub backwards.
  Repeat on an angled crease to catch assumptions about world axes.

**First model test** · Author a butterfly with independently posed wings
using these operations. A butterfly-specific motion in the engine would
leave the original limitation in place.

### 2. Reuse traditional techniques across bases

Bind reverse, squash and petal folds to the selected tip, pocket walls and
hinges. Add rabbit-ear, sink and swivel folds as their prerequisites become
available. Build the four additional bases above from shared operations.
Demonstrate the same reverse fold on two different bases. Use a jumping
frog to test the fold sequence and leg placement. Simulating a jump is
outside this milestone.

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
| [Player](../src/player.ts), [saved lesson reader](../src/saved.ts) | The player already interpolates hinge angles. The reader accepts only ±180° for hinges and rigid turns. Extend hinge validation separately and verify export compatibility. |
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
