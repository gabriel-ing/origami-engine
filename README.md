# Origami Engine

Write a folding lesson in terms of corners, creases and flaps. Compile it into a file that Fold Studio can play one step at a time.

**[Read the specification](SPEC.md)** · [Source example](examples/diagonals.instructions.json) · [Playable result](examples/diagonals.fold.json) · [Proposed crane lesson](examples/crane.instructions.json)

```json
{
  "id": "first",
  "op": "fold",
  "from": "nw",
  "to": "se",
  "text": "Bring the upper-left corner to the lower-right corner."
}
```

The author names two corners. The compiler finds the crease, selects the moving panels, assigns a direction and records the two sides of the paper. The original corner names stay attached to the sheet through a turnover.

## Try the example

Download [diagonals.fold.json](examples/diagonals.fold.json) using GitHub's **Download raw file** action. Choose **Open instructions** in Fold Studio and select the downloaded file. The lesson folds one diagonal, pauses for a check, opens the sheet, turns it over and folds the other diagonal.

To change the lesson, edit [diagonals.instructions.json](examples/diagonals.instructions.json) and rebuild. The prototype uses Python 3.10+ and the dependency in [requirements.txt](requirements.txt).

```sh
python -m pip install -r requirements.txt
python prototype/compiler.py examples/diagonals.instructions.json lesson.fold.json
python -m unittest discover -s tests -v
```

The optional Node.js integration test imports the generated fixture through a separate Fold Studio checkout. It reads the player modules without changing the app.

```sh
node tests/player.mjs /path/to/fold-studio
```

## Scope

| Status | Capability |
|---|---|
| Working | Schema checks, diagonal valley and mountain folds on an open square, checkpoints, unfolding, whole-sheet turnovers and a player-ready JSON file |
| Specified for core | General point alignment, arbitrary panel splitting, named outputs and exposed-layer selection |
| Proposed for compound | Reusable bases, petal and inside reverse folds, wing spreading, body opening and contact validation |

The [schema](schema/instructions.schema.json) accepts the proposed compound syntax so authors can review the format. The prototype deliberately rejects unsupported geometry. The crane file is a design example. The next engineering milestone is general flat folds with material identity and layer-order tests.

See [the acceptance criteria](SPEC.md#10-errors-and-verification) and [implementation order](SPEC.md#11-implementation-order).
