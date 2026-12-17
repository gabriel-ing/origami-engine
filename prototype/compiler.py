"""Executable example for the diagonal subset. See SPEC.md for the full target."""
import argparse
import json
from pathlib import Path

from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parents[1]
SCHEMA = json.loads((ROOT / "schema/instructions.schema.json").read_text())
CORNERS = ["sw", "se", "ne", "nw"]
FACETS = [[4, i, (i + 1) % 4] for i in range(4)]
TITLES = {"fold": "Fold the corner", "unfold": "Open the fold",
          "turnOver": "Turn the sheet over", "checkpoint": "Check the layers"}


def unique(items):
    result = {}
    for key, value in items:
        if key in result:
            raise ValueError(f"E_SCHEMA duplicate key {key}")
        result[key] = value
    return result


def reject_constant(token):
    raise ValueError(f"E_SCHEMA invalid number {token}")


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"), object_pairs_hook=unique,
                      parse_constant=reject_constant)


def hint(ranks):
    return {"axis": [0, 0, 1], "ranks": ranks}


def compile_lesson(source):
    error = next(Draft202012Validator(SCHEMA).iter_errors(source), None)
    if error:
        raise ValueError(f"E_SCHEMA {error.json_path} {error.message}")
    if source.get("profile", "core") != "core":
        raise ValueError("E_UNSUPPORTED_PROFILE compound recipes are design targets")
    sheet = source["sheet"]
    size = sheet["sizeMm"]
    h = size / 2
    uv = [[-h, -h], [h, -h], [h, h], [-h, h], [0, 0]]
    positions = [[x, y, 0] for x, y in uv]
    ranks = [0] * 4
    mesh = {"id": "square", "sheet": "paper",
            "vertices": [{"id": name, "uvMm": p} for name, p in zip(CORNERS + ["center"], uv)],
            "faces": [{"id": f"f{i}", "vertices": face} for i, face in enumerate(FACETS)]}
    operations, steps, seen = [], [], set()
    pending = None
    for step in source["steps"]:
        name, op = step["id"], step["op"]
        if name in seen or name in CORNERS + ["north", "south", "east", "west", "center"]:
            raise ValueError(f"E_ID {name} is reserved or already used")
        seen.add(name)
        runs = []
        motion = {"id": name, "mesh": "square", "sheet": "paper", "kind": "hinge",
                  "durationMs": step.get("durationMs", 2200), "easing": "smoothstep",
                  "startPositionsMm": positions, "startLayerHint": hint(ranks),
                  "layers": [], "creases": []}
        if op == "checkpoint":
            if not operations:
                raise ValueError(f"E_NO_POSE {name} needs an earlier operation")
        elif op == "turnOver":
            if pending:
                raise ValueError(f"E_SUBSET {name} unfold before turning in this prototype")
            axis = step["axis"]
            endpoint = [h, 0, 0] if axis == "x" else [0, h, 0]
            motion.update(kind="rigid", axisMm=[[0, 0, 0], endpoint], angleDeg=180)
            positions = [[x if axis == "x" else -x, y if axis == "y" else -y, 0]
                         for x, y, z in positions]
        elif op == "fold":
            if pending or step.get("layers", "all") != "all":
                raise ValueError(f"E_SUBSET {name} requires one open sheet")
            if step["from"] not in CORNERS or step["to"] not in CORNERS:
                raise ValueError(f"E_SUBSET {name} use original corner names")
            i, j = CORNERS.index(step["from"]), CORNERS.index(step["to"])
            if i == j:
                raise ValueError(f"E_COINCIDENT {name} choose distinct points")
            if (i + 2) % 4 != j:
                raise ValueError(f"E_SUBSET {name} use opposite corners")
            a, b = (i + 1) % 4, (i + 3) % 4
            p, q, v = positions[a], positions[b], positions[i]
            side = (q[0]-p[0])*(v[1]-p[1]) - (q[1]-p[1])*(v[0]-p[0])
            sign = 1 if step.get("direction", "valley") == "valley" else -1
            moving = [k for k, face in enumerate(FACETS) if i in face]
            # The crease assignment in the material chart is relative to A.
            winding = positions[0][0] * positions[1][1] - positions[0][1] * positions[1][0]
            assignment = "valley" if sign * winding > 0 else "mountain"
            motion.update(axisMm=[p, q], angleDeg=sign * (180 if side > 0 else -180),
                          movingFaces=[f"f{k}" for k in moving],
                          creases=[{"id": name + ".crease", "sheet": "paper",
                                    "segmentMm": [uv[a], uv[b]], "assignment": assignment,
                                    "establishedAt": 1}])
            pending = motion
            positions = [positions[j] if k == i else point for k, point in enumerate(positions)]
            ranks = [sign if k in moving else 0 for k in range(4)]
        elif op == "unfold":
            if not pending or pending["id"] != step["of"]:
                raise ValueError(f"E_UNDO {name} must name the active fold")
            motion.update(axisMm=pending["axisMm"], movingFaces=pending["movingFaces"],
                          angleDeg=-pending["angleDeg"])
            positions, ranks = pending["startPositionsMm"], pending["startLayerHint"]["ranks"]
            pending = None
        if op != "checkpoint":
            motion["endLayerHint"] = hint(ranks)
            operations.append(motion)
            runs.append({"operation": name, "from": 0, "to": 1})
        title = step.get("title", TITLES[op])
        steps.append({"id": name, "title": {"en": title}, "body": {"en": step["text"]}, "runs": runs})
    return {"format": "fold-spec", "specVersion": "1.0.0-draft.1", "defaultLocale": "en",
            "metadata": {"title": {"en": source["title"]},
                         "materialOutside": "A" if sheet["up"] == "outside" else "B"},
            "sheets": [{"id": "paper", "widthMm": size, "heightMm": size,
                        "front": {"color": sheet["outside"]}, "back": {"color": sheet["inside"]}}],
            "geometry": {"meshes": [mesh], "operations": operations}, "instructions": {"steps": steps}}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    try:
        if args.source.resolve() == args.output.resolve():
            raise ValueError("E_OUTPUT choose a distinct output file")
        result = compile_lesson(read(args.source))
        args.output.write_text(json.dumps(result, indent=2, ensure_ascii=False, allow_nan=False) + "\n",
                               encoding="utf-8")
    except (OSError, ValueError) as exc:
        cli.exit(1, str(exc) + "\n")
