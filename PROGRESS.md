# Implementation history and roadmap

## Current status

The [offline viewer](docs/README.md) includes 32 lessons, up from 22 at the
start of the [reusable folds handoff](docs/engine-handoff.md). The library
contains 31 single-sheet lessons and one multi-sheet assembly. All four
handoff milestones have tested implementations within the limits below.

## GitHub Pages

[Viewer CI](.github/workflows/viewer.yml) packages only the tested static
viewer for Pages on public main-branch pushes and manual runs. The release
ZIP remains separate. The hosted Chromium check passed with a project
subdirectory and a relative catalogue request. Live publication awaits
[Pages setup](README.md#github-pages) after the visibility change.

## Advanced animal lessons

Three original [Advanced lessons](docs/README.md#advanced-collection) start
from flat squares and include every preparation and shaping motion.

- Grey heron in flight has 39 steps. Four nested neck reverses form the
  S-shaped neck and bill. The other point forms trailing legs and toes.
- Sea turtle has 24 steps. A waterbomb base provides four independent
  points. The head pleat and nose tuck precede the two 32° paddle lifts.
- Emperor penguin has 19 steps. Two return folds bring the flippers out
  from behind the body. The last fold sets the bill 35° off the breast.

All 83 regular tests and both browser checks passed. The
[animal replay tests](tests/animals.test.mjs) compare all 82 motions at
halfway and completion after serialization and check layer continuity,
seams and final landmarks. All three finished poses and selected intermediate
folds were inspected in offline Chromium. Physical folding remains untested.

## Viewer and engine review

### Opening a lesson

The build now validates and embeds the first result as gzip. Local imports
and changed hosted sources still use the worker. The final HTML grew from 495,394
to 525,915 bytes. Across five alternating runs per build in fresh offline
Chromium 141 pages at 1100 × 740, median time from navigation until the
crane's busy indicator cleared fell from 1,941 ms to 431 ms (78%).
The original build was `ced90a8`. These local measurements include painting
the first canvas and exclude network transfer.

The hosted catalogue no longer blocks interaction. The new
[hosted test](tests/hosted.mjs) holds the response open, checks that browsing
cancels the refresh and verifies that a changed first model loads on reload.
The initial 80 engine tests, viewer build and hosted test passed.

### Contact checks and saved documents

The contact sweep now rejects parallel triangles with a conservative
component bound, reuses the axis length and avoids temporary arrays for
one-sided slices. Pair budgets, tolerances and sampling are unchanged.
Serialising the complete result of `openDocument` for every catalogue item
gave identical output before and after across all 29 entries.

Local Node 24.24.0 medians in milliseconds (`npm run bench`, ten trials).
The largest fixture improved by 26%. Small cases varied in both directions.

| Model | Before | After |
| --- | ---: | ---: |
| Half | 1.19 | 1.38 |
| Dog | 6.42 | 9.47 |
| Bird | 53.45 | 44.51 |
| Reverse | 2.64 | 1.86 |
| Crane | 1304.13 | 967.13 |

The saved reader rejects repeated moving face IDs and zero-length creases.
The latter could make every edge look creased. Regression cases are in
[the saved lesson suite](tests/saved.test.mjs). Offline Chromium also passed
the full round trip and failed-load recovery suite for the startup change.

### Playback and controls

Zoom, orbit and slider gestures now combine pending changes before drawing.
Playback reuses its pixel buffers, cancels stale animation callbacks on pause
and carries milliseconds across steps with different durations. A burst of
ten wheel events produces one paint at the next refresh and restores full
resolution after 120 ms of inactivity.

The final pose has its own menu entry. Previously the menu already selected
the last fold, so selecting it again did nothing. The viewer also marks the
active library card, disables unavailable navigation buttons, adds keyboard
camera controls and exposes the current timeline step to screen readers.

All 80 regular engine tests passed. The [browser suite](tests/viewer.mjs) passed in Chromium 141. It
checks wheel batching, keyboard orbit, rapid playback restarts, last-step
selection, exports, recovery, hosted refresh and narrow layouts. Regenerating
all 29 covers produced no changes. The two opt-in limits still fail with
`E_INDETERMINATE` and `E_LAYER_ENCODING`. The separate Fold Studio checkout
was unavailable for the optional importer test.

## Reusable folds and assemblies

| Milestone | What shipped | Example and verification |
| --- | --- | --- |
| 1. Independent hinges | A reopened fold retains its moving material through later cuts. A relative `hinge` turns that material about the current crease. Prepare the crease before lifting the flap. | [Butterfly](examples/butterfly.instructions.json) ends with its wings 19° and 27° above the body. [Hinge tests](tests/hinge.test.mjs) cover fixed regions, undo and replay. |
| 2. Traditional folds | Added kite, fish, waterbomb and frog bases, a four-petal fan, rabbit ears, sinks and swivels. Reverse and squash folds work in several orientations. Each recipe still requires a [specific starting shape](docs/authoring.md#compound-moves). | [Jumping frog](examples/frog.instructions.json) uses a waterbomb base and a return pleat. [Base tests](tests/bases.test.mjs) also check the separate frog base. [Pocket tests](tests/pocket.test.mjs) cover supported wall and tip positions. |
| 3. Coordinated collapse | `vertexFold` solves four creases at one flat-foldable vertex. The author chooses a fixed panel, fold directions and at least one angle. Star and Miura retain dedicated mechanisms. | The [four-crease example](docs/authoring.md#four-creases-at-one-vertex) and [tests](tests/advanced.test.mjs) cover intermediate poses, edge lengths and conflicting constraints. |
| 4. Multi-sheet assembly | Place folded units by material anchors, align straight edges or slide a tab between flat layers. The viewer plays placements and saves the unit histories with the assembly. | [Pinwheel ornament](examples/pinwheel.assembly.json) aligns eight kites. Separate [assembly tests](tests/assembly.test.mjs) cover tucks, closed entrances, right-angle joins and overturned pockets. |

The latest fix carries each unit’s layer axis through rotation. Turning a
flat pocket upside down reverses the expected order of its walls. A vertical
unit keeps its own layer direction when the viewer resolves overlapping faces.
See [placing a unit](docs/assembly.md#place-a-unit) for the coordinate rules.

## Verification

Results for [`5765a4b`](https://github.com/gabriel-ing/origami-engine/commit/5765a4bcf95ca1e045dd99c694efdc8c265181c5) on `engine/typescript` are recorded separately from the historical counts below.

| Check | Result |
| --- | --- |
| `npm test` | 73 passed, including geometry, validation, saved replay and catalogue coverage. |
| `npm run test:viewer` | Passed in offline Chromium. The [browser suite](tests/viewer.mjs) covers desktop and narrow layouts, recovery after failed loads and save/reopen checks for all three formats. |
| [Opt-in limits tests](tests/limits.mjs) | Two known failures. Continuous contact certification returns `E_INDETERMINATE`. Coupled Fold Studio export returns `E_LAYER_ENCODING`. |
| Fold Studio importer | Unverified. The optional integration check needs a separate Fold Studio checkout. |

Contact checks sample poses. A passing result can still miss a crossing
between samples. The [assembly model](docs/assembly.md) uses zero-thickness
sheets and does not predict friction or joint strength.

See the [roadmap](#roadmap) for open work. The following audit and numbered
sections describe earlier development stages.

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

The [advanced collection](docs/README.md#advanced-collection) also includes
the Ember dragon with nested reverses and independent wing bends, the
16-point Solstice star and a 100-panel Miura grid. For dense models the
contact checker chooses a sweep axis that reduces overlapping intervals.

## Roadmap

- [ ] Support new creases on raised panels and selection of buried pockets beyond the current recipe setups.
- [ ] Coordinate multiple interacting vertices in a single authored collapse.
- [ ] Test the remaining [acceptance models](docs/engine-handoff.md#longer-term-acceptance-test) and record the first unsupported step for each.
- [ ] Certify contact between sampled poses and support coupled export to the unmodified Fold Studio player. Track each guarantee in the [limits suite](tests/limits.mjs).
- [ ] Add optional direction arrows to teaching steps so learners can see
  which part of the paper moves and where it lands.
