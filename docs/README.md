# Origami Engine guides

- [Write a lesson](authoring.md) covers the JSON format, named points, layers and supported recipes.
- [Compile and replay](engine.md) covers the CLI, JavaScript, workers, output formats and validation.
- [Implementation history and roadmap](../PROGRESS.md) records milestones and open work.
- [Draft specification](../SPEC.md) describes the design, including proposals beyond the current release.

## Try the offline viewer

From the repository root, use Node.js 22 or newer.

```sh
npm ci
npm run viewer
```

Open `site/index.html` directly. The file contains the compiler worker, validator,
player and all nine examples. You can copy the file to another machine and
use it offline. Rebuild it after editing the viewer, engine or examples.

The viewer opens on the finished crane. Press **Play** to start at the first
fold. Drag to orbit, scroll to zoom, or use the timeline to inspect a motion.
**Other side** changes the camera. A `turnOver` instruction moves the sheet
and changes the layer order for subsequent folds.

## Inspect paper

| Control | Effect |
| --- | --- |
| Render style | Natural paper adds grain and shading. Soft matte smooths the finish. Metallic foil adds highlights. Ink diagram emphasises lines. Original uses the earlier lighting. |
| Edge thickness | Draws a rim on exposed edges and folded silhouettes. The default is 2 px. Choose 0 to hide it or up to 6 px in half-pixel steps. Tilt the model to see the edge. |
| Outside and Inside | Override the two pigments for the current view. Edit the source sheet colours to keep them in a lesson. |
| Creases and Mesh | Show established creases or the underlying triangles. |
| Isolate rank | Show only faces at one layer rank for the current pose. Choose All layers to restore the full model. |
| Material map | Show the original flat sheet. This temporarily disables style and thickness. |

The viewer keeps the selected style and thickness when opening another lesson
in the same session. Both controls affect display only. The compiler still
models a sheet with zero thickness. A wider rim does not separate stacked
layers, change the motion, or alter collision checks.

## Open and save

**Open JSON** accepts author instructions and both kinds of lessons produced
by this engine. The viewer rejects files over 12,000,000 bytes. It checks a
new file in a worker before replacing the active lesson. A failed load pauses
playback and keeps the last working lesson and timeline position.

**Save lesson** downloads resolved playback data. Keep the original
`.instructions.json` separately for editing. **Save report** downloads the
checks for the current lesson. A report cannot be opened as a lesson.
Reopening a saved lesson recalculates the checks available without source.
See [report differences](engine.md#reports).
