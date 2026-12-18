# Implementation history and roadmap

## Current status

The offline viewer has 25 lessons across Christmas, Models, Advanced and Practice.
The [butterfly](examples/butterfly.instructions.json) uses two core
`hinge` instructions to pose the wings independently. The engine follows
the original moving faces through later cuts and resolves each crease in
the current pose. Partial turns save and reopen as `fold-spec`.
The [Christmas collection](docs/README.md#christmas-collection) has five levels.
The [advanced collection](docs/README.md#advanced-collection) adds nested
reverses and independent wing bends on the dragon, a 16-point radial
collapse and a 100-panel Miura grid. The contact checker chooses the
sweep axis with fewer overlapping intervals to keep dense models within
the existing work budget.

The viewer supports all three saved lesson formats, five render
styles, layer spacing and edge thickness. See the [guides](docs/README.md)
for current usage. The milestones below describe the state at each stage.

Contact checks are sampled. Continuous certification and export of coupled
motions to an unmodified Fold Studio reader remain open. The opt-in
[limits tests](tests/limits.mjs) track both gaps.

## Original technical audit

Baseline 2ff5e21. The diagonal fixture and player test define the wire contract.
The prototype bakes in a four-triangle fan, one pending inverse and a whole-sheet
winding sign. It cannot track new cuts through nested inverses, opposite
assignments on stacked material or which layer can leave a stack. The schema
allows proposed recipes without a solver and has no author syntax for referring
to arbitrary edge points other than UV. The draft sampled player path can
strain paper between keys. Metric and contact claims must remain separate.

1. Build a scale-independent material subdivision, preserve indices and ancestry,
   and test arbitrary bisectors, rotations, accessible components and inverses.
2. Validate source and names, replay on a common refined chart, export the
   player contract, port prototype tests and retire Python.
3. Derive and test coupled rigid motions with explicit preconditions and
   closure constraints. Fail closed on unimplemented recipes.
4. Test contact and order separately from metric preservation. Record sampling
   times, errors and known counterexamples. Benchmark representative lessons.
5. Ship an offline viewer and exercise real browser playback. Treat the crane
   as an acceptance case until every constituent motion is verified.

Each milestone is committed after testing. See SPEC.md for tolerances and
the proposed operations.

## 1. Material geometry

Implemented convex cell clipping, edge-indexed refinement of every endpoint,
fan triangulation, point location, signed rotations, nested undo, turnover and
exposed connected component selection. Four test groups pass including 90
scale and orientation variations. Accessibility currently uses positive-area
planar overlap. Motion validation follows in milestone 4.

## 2. Compiler

Added a build-time standalone validator derived from the 0.1 schema, a module
worker, JSON diagnostics and a CLI with atomic output replacement. Migrated
the Python regression suite and regenerated the diagonal fixture. The common
refinement may use two triangles for repeated folds on the same diagonal.
All four core examples replay in both directions. Fold Studio itself has not
been exercised because the separate checkout was unavailable.

## 3. Constrained mechanisms

Revision 1 expands a square base, two petal folds with released guides and
isolated inside/outside reverse folds. Analytic constraints replace numerical
iteration for these symmetric cases. The bird lesson exercises 21 motions.
16 test groups pass including 81 samples per coupled motion. Coupled operations
use an explicit native format while the external sampled player contract is
unverified. At this milestone the crane stopped at narrowPoints. Applying the isolated
reverse mechanism to an attached bird-base packet would break the attachments.

## 4. Sampled verification

Each build checks area, panel edge and diagonal strain, hinge attachments,
step boundaries and alignment. A sweep over triangle bounds tests transverse
intersections at adaptively chosen times. Flat endpoint witnesses check
ordering and the direction of approach. This does not certify continuous
contact or resolve collisions. The pair budget fails closed. Added regressions
for tangency, intermediate penetration, rank exchange and budget exhaustion.

## 5a. Attached packets

The original eleven-call crane now compiles to 32 native motions. The new
linkage opens an entire material sector along the existing spine so a point
can invert without detaching its walls. Successive inversions solve together.
Root and shoulder locations are revisioned proportions of the narrowed base.
Tests measure neck, tail, beak and both wing angles, plus the final 6 mm
separation of the two wing-root landmarks. The paper between the shoulder
hinges opens as two rigid strips. Contact coverage remains sampled.

## 5b. Offline viewer

The viewer build emits one HTML file with its worker, validator and seven
lessons embedded. A Chromium run with networking disabled exercised the
crane, playback, inspection flip, UV map, a local JSON file and recovery from
invalid input. The viewer uses the exported evaluator and a separate
orthographic depth buffer. Coplanar ties use transported ranks.

## 5c. Quarter-sheet squash

Added an isolated squashFold for the upper flap after two perpendicular
half folds. A first trial used a constant angular velocity for the outer
diagonal and failed strain validation at progress 0.03125. Solving the
diagonal and rim dot product together passes the same regression. The
offline build now includes the eighth example.

## Validation and references

Material crease marks now subdivide with the chart. Reports include packet
members, oriented edges, independent angle measurements and original paths.
A strict output option rejects incompatible coupled operations and a strict
continuous option rejects unsupported certification. All 24 regular tests pass.
The opt-in limits suite reproduces two open issues, including a narrow
intersection missed by 33 uniformly spaced samples.

## Offline lesson round trips

The viewer now reopens both exported formats in its worker. The offline
Chromium test saves and reopens the crane and two diagonals, scrubs each
timeline and compares the exported bytes. Failed imports preserve the
selected file, frame, timeline and report. A delayed file read cannot
replace a more recent selection. All 27 regular tests and the browser
test pass. Contact checks remain sampled.

## Viewer controls and examples

The ninth example, [Paper heart](examples/heart.instructions.json), uses
core moves. Offline browser checks cover its saved lesson alongside the
crane and two diagonals. Natural paper, Soft matte, Metallic foil, Ink
diagram and Original share the same evaluator. The edge slider draws a
rim in screen pixels. The Layers camera and spacing slider let users inspect
overlapping panels separately. The viewer derives offsets from overlap and
rank at each endpoint, then interpolates them during playback. Poses,
contacts and exports stay unchanged.

## Model library

Ten new core lessons include the five Christmas projects, a tulip, a fox,
a sailboat, a strawberry cone and a pencil. The library builds previews
from lesson geometry in the offline viewer. The regular tests check all
five seasonal outlines and the browser test opens each difficulty level.

## Roadmap

- [x] Pose independent flaps with relative partial turns and test them on a butterfly.
- [x] Add reusable pocket and corner folds, waterbomb, fish, kite and frog bases. Test the waterbomb base and return pleat on the [jumping frog](examples/frog.instructions.json).
- [x] Solve four coordinated creases at one flat-foldable vertex with an authored fixed panel, directions and angle constraints.
- [x] Place multiple sheets, check flat tucks and replay the [eight-unit pinwheel](examples/pinwheel.assembly.json).
- [ ] Extend the [handoff](docs/engine-handoff.md) examples to arbitrary buried pockets and interacting vertices. The elephant, stag, rose and box remain longer-term acceptance models.
- [ ] Add optional direction arrows to teaching steps so learners can see
  which part of the paper moves and where it lands.
