# Origami Engine

Compile material-point instructions into a static, single-sheet Fold Studio
lesson. Read [SPEC.md](SPEC.md) and [implementation status](PROGRESS.md).

Install Node 22+ for development and run the following commands.

```sh
npm ci
npm test
node tools/compile.mjs examples/dog.instructions.json dog.fold.json > dog.report.json
node tests/player.mjs /path/to/fold-studio
```

The last test requires a separate Fold Studio checkout. The compiler and
player data have no server dependency. Import compile from dist/index.js in
a browser or post {id, source} to dist/worker.js as a module worker. Source
can be a parsed object or JSON text. Pass text to detect duplicate keys.
The result contains lesson and report. Worker failures carry a structured
error and the original request ID.

Try the [half fold](examples/half.instructions.json), [diagonals](examples/diagonals.instructions.json),
[dog face](examples/dog.instructions.json) and [envelope](examples/envelope.instructions.json).
The [crane](examples/crane.instructions.json) remains an acceptance target.
