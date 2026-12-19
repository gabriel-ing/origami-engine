# Origami Engine guides

- [Write a lesson](authoring.md) covers the JSON format, named points, layers and supported recipes.
- [Compile and replay](engine.md) covers the CLI, JavaScript, workers, output formats and validation.
- [Assemble folded sheets](assembly.md) covers material anchors, inserting tabs and replaying multi-sheet ornaments.
- [Engine handoff](engine-handoff.md) tracks reusable folds, their tests and remaining limitations.
- [Implementation history and roadmap](../PROGRESS.md) records milestones and open work.
- [Draft specification](../SPEC.md) describes the design, including proposals beyond the current release.

## Try the web app or offline viewer

From the repository root, use Node.js 22 or newer.

```sh
npm ci
npm run build:viewer
```

Open `dist/viewer/index.html` directly, run `npm run preview:viewer` to serve
it locally at http://127.0.0.1:4173, or deploy the complete `dist/viewer/`
directory to a static host. The legacy `site/` output is also generated. The HTML contains the compiler worker, validator, player and every
example lesson. The build validates and compresses the first lesson so it
can open immediately. Browsers without gzip stream support use the worker.
Hosted pages check `models.json` in the background for up to four seconds.
Starting to interact cancels this refresh to keep the current session stable.
Reload to pick up a changed catalogue. Rebuild and
redeploy after changing the viewer, engine or examples.

Add an instruction (`*.instructions.json`) or assembly (`*.assembly.json`) in
`examples/` and it appears automatically on the next build. Use
`examples/library.json` only to override collection, level, orientation or
ordering. Instructions default to Models; assemblies default to Advanced.

The viewer opens on the finished crane. Press **Play** to start at the first
fold. Drag to orbit, pinch or scroll to zoom, or use the timeline to inspect a motion.
For keyboard control, focus the model with Tab. Use the arrow keys to orbit
and **+** or **−** to zoom. The material map stays flat.
The instruction dropdown lists numbered steps and a separate **Finished model**
option. Select the last numbered step to watch the final fold again.
**Other side** under **View & paper settings** changes the camera. A `turnOver` instruction moves the sheet
and changes the layer order for subsequent folds.

## Model library

**Library** pauses playback. Browse Models, Christmas, Advanced and Practice, plus any additional collections. A card shows the finished fold and the
number of teaching steps. A purple outline marks the active built-in lesson. Select a card to inspect the result and press
**Play** to fold from the start. The dropdown under **Files & validation** opens the first instruction
directly. **Close** or Escape returns to the same pose.

Library cards use WebP snapshots embedded in the viewer. Browsing collections
does not compile the lessons. To refresh the pictures and step counts after
changing a model or its appearance, run `npm run covers` with Chromium installed
(set `CHROMIUM_PATH` if needed), then `npm run build:viewer`. Commit
`viewer/covers.json` with the change. A new or edited lesson without a matching
snapshot stays selectable with an **Open lesson** label.

Choose **Models → Butterfly** to see the [partial hinges](authoring.md#partial-hinges).
Drag the timeline between steps 9 and 10. The right wing moves while the
left wing stays 19° above the body. Choose **Layers** to compare the angles.

Choose **Models → Jumping frog** to see the waterbomb collapse at step 7.
In steps 16 and 17, watch the back feet fold up and down while the forelegs
stay in place. The lesson ends with the folded spring. It does not simulate a jump.

## Advanced collection

After the 32-step crane, choose **Library → Advanced**. Ten projects
use a single square. The ornament uses eight. The suggested difficulty reflects the precision and
coordination involved. Use the timeline to inspect the moves below.

| Model | Square | Steps | What to try |
| --- | --- | --- | --- |
| [Grey heron in flight](../examples/heron.instructions.json) | 260 mm | 39 | Start with the pale side up. At steps 28–33, alternate the neck and leg work. Follow the four neck reverses out to the bill. Open the chest before shaping each wing at the elbow and wrist. |
| [Sea turtle](../examples/turtle.instructions.json) | 240 mm | 24 | Start cream side up. Collapse the double triangle at step 7. Separate the four flippers at steps 8–15. Pleat the head out of the shell, tuck the nose and raise the two front paddles independently. |
| [Emperor penguin](../examples/penguin.instructions.json) | 240 mm | 19 | Start with a dark diamond. Reopen the bill crease at step 5. Return each side behind the breast at steps 8 and 10. Tilt the view to see both flippers and the projecting bill at steps 17–19. |
| [Hammerhead shark](../examples/hammerhead.instructions.json) | 150 mm | 38 | Mark the horizontal guides at steps 4–8 and pinch the first ears at 17–18. Watch the third pinch at 24 and the hammer open at 37–38. |
| [Seahorse](../examples/seahorse.instructions.json) | 150 mm | 21 | Mark both diagonals and upper edges at steps 1–8. Follow the kite pockets at 11–14, the head wrap at 16 and the tail curl at 19–21. |
| [Ember dragon](../examples/dragon.instructions.json) | 250 mm | 41 | From step 28, nest three reverse folds on each end. Shape each wing separately from step 36. |
| [Phoenix in flight](../examples/phoenix.instructions.json) | 250 mm | 41 | Shape the beak and tail with nested reverse folds, then bend each wing at three stations. |
| [Dense Miura tessellation](../examples/dense-miura.instructions.json) | 300 mm | 45 | Align 144 panels and 121 interior crossings during the final collapse. |
| [Solstice star](../examples/star.instructions.json) | 300 mm | 45 | Tuck the rim behind, then bisect the sectors. At step 45, gather 32 alternating creases into 16 points. |
| [Miura tessellation](../examples/miura.instructions.json) | 300 mm | 37 | Precrease through a pleated stack. At step 37, bring 100 panels together across 81 interior crossings. |
| [Pinwheel ornament](../examples/pinwheel.assembly.json) | 8 × 100 mm | 8 | Slide each folded kite into place. Watch the last two long edges meet at step 8. |

The shark adapts [Matsuno Yukihiko’s hammerhead](https://origamiok.com/origami-hammerhead-shark/).
The paired ears and third pinch lead to a simplified tail flap and separate head hinges.
The [OrigamiOK seahorse](https://origamiok.com/how-to-make-an-origami-seahorse/)
inspired the paired kite pockets. Each opens fully before pinching, and the head
and tail use a shorter shaping sequence. Both are adaptations for this player.

The heron, turtle and penguin are original, stylised lessons. Each starts
with an uncreased square. Use **Other side** to inspect the turtle’s rear
flippers or the penguin’s return folds. Measurements refer to the listed
sheet size and are approximate.

**Save lesson** exports the penguin as `.fold.json`, the other single-sheet
projects as `.engine.json` and the ornament as `.assembly.json`. The engine samples contact during
playback checks. These instructions have yet to be tested with physical paper.

The [assembly timeline](assembly.md) starts with folded units. On the
pinwheel, steps 2–8 slide one kite at a time against the previous kite.
The edges line up without a fastener. The [two-sheet tuck](assembly.md#try-a-two-sheet-tuck)
shows how to insert a tab between layers. The viewer
uses each unit’s own colours and shows the exact placement. Single-sheet
controls for the material map, colour overrides, spacing and rims are
hidden until you return to a single-sheet lesson.

## Christmas collection

Use a two-colour square. The examples use 180 mm paper. The levels are a
suggested learning order based on the folds and layer choices involved.

| Level | Model | Steps | Main skill |
| --- | --- | ---: | --- |
| 1 | [Santa hat](../examples/hat.instructions.json) | 4 | Turn up a contrasting brim and bend the tip |
| 2 | [Wrapped gift](../examples/gift.instructions.json) | 5 | Match opposite flaps to leave an even ribbon |
| 3 | [Winter bauble](../examples/bauble.instructions.json) | 8 | Shape four corners while keeping the gold cap centred |
| 4 | [Christmas stocking](../examples/stocking.instructions.json) | 10 | Narrow a layered strip and turn a diagonal heel |
| 5 | [Christmas tree](../examples/tree.instructions.json) | 11 | Lift individual flaps for the trunk and two branch pleats |

For the tree, choose **Other side** at the trunk fold to see the back flap.
Switch back for the branches. **Layers** shows the pleats from a low angle.

## Inspect paper

Open **View & paper settings** for these controls.

Try **Half fold**, advance to the end and choose **Layers**. This fits the
model at a shallow angle so you can see both faces. Increase **Layer spacing**
to follow an individual flap. On narrow screens, the settings section sits below the instructions. Use **Other side** to check the back. From
**Top**, a flat stack still projects onto the same outline.

| Control | Effect |
| --- | --- |
| Render style | Natural paper adds grain and shading. Soft matte smooths the finish. Metallic foil adds highlights. Ink diagram emphasises lines. Original uses the earlier lighting. |
| Layer spacing | Separates overlapping panels for display. Defaults to 35%. Set 0% for the exact pose and 100% for the widest separation. |
| Edge thickness | Draws a rim on exposed edges and folded silhouettes. The default is 2 px. Choose 0 to hide it or up to 6 px in half-pixel steps. Tilt the model to see the edge. |
| Outside and Inside | Override the two pigments for the current view. Edit the source sheet colours to keep them in a lesson. |
| Fold guides | Follow the ring to the arrowhead. The step counter shows hinge direction and angle for the moving flap. Blue dashes mark valley folds and orange dash-dot lines mark mountain folds for the current motion. The material map omits arrows and shows new crease assignments relative to the original sheet. Guides hide on isolated ranks and finished models. |
| Creases and Mesh | Show established creases or the underlying triangles. |
| Isolate rank | Show only faces at one layer rank for the current pose. Choose All layers to restore the full model. |
| Material map | Show the original flat sheet. This temporarily disables style, spacing and thickness. |

The viewer keeps the selected style, spacing and thickness when opening
another lesson in the same session. Spacing follows the fold motion. The
viewer compresses dense stacks and draws connecting strips at exposed folds.
High values exaggerate the gaps to make layers easier to count. The percentage
is a display setting. The underlying sheet has zero thickness, and spacing
leaves collision checks, fold positions and saved files unchanged.

## Open and save

Under **Files & validation**, **Open JSON** accepts author instructions, saved lessons and assemblies produced
by this engine. The viewer rejects files over 12,000,000 bytes. It checks a
new file in a worker before replacing the active lesson. A failed load pauses
playback and keeps the last working lesson and timeline position.

**Save lesson** downloads resolved playback data. Keep the original
instruction or assembly source separately for editing. **Save report** downloads the
checks for the current lesson. A report cannot be opened as a lesson.
Reopening a saved lesson recalculates the checks available without source.
See [report differences](engine.md#reports).
