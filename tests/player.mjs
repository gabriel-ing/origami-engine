// Optional integration test against a neighbouring Fold Studio checkout.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

const path = process.argv[2];
if (!path) throw Error('Provide a Fold Studio checkout path.');
const load = name => import(pathToFileURL(resolve(path,'src',name)));
globalThis.compileFoldSequence = (await load('fold-sequence.mjs')).compileFoldSequence;
await load('lessons.js');
const doc = JSON.parse(readFileSync(new URL('../examples/diagonals.fold.json',import.meta.url)));
const {sequence,model} = FoldLessons.read(doc);
assert.equal(model.color, '#B96851');
assert.equal(model.reverseColor, '#F4F1E8');
assert.equal(sequence.steps.length,5);
const [first,check,open,flip,last] = sequence.steps;
assert.deepEqual(check.start,first.end);
assert.deepEqual(check.start,check.end);
assert.ok(open.end.some(f=>f.creaseEdges.some(Boolean)));
function point(faces,id) {
  const f=faces.find(f=>f.meshIndices.includes(id));
  return f.vertices[f.meshIndices.indexOf(id)];
}
function near(a,b) {assert.ok(Math.hypot(...a.map((x,i)=>x-b[i]))<1e-7);}
near(point(first.end,3),[1,-1,0]);
near(point(open.end,3),[-1,1,0]);
near(point(flip.end,2),[-1,1,0]);
near(point(last.end,2),[1,-1,0]);
assert.ok(point(first.sample(.5),3)[2]>1);
assert.ok(point(last.sample(.5),2)[2]>1);
for (const step of sequence.steps) {
  for (const t of [0,.25,.5,.75,1,.5,0]) {
    for(const f of step.sample(t)) {
      assert.equal(f.frontMaterial,'back');
      f.vertices.forEach((v,i)=>{
        const dist=(a,b)=>Math.hypot(...a.map((x,k)=>x-b[k]));
        assert.ok(Math.abs(dist(v,f.vertices.at(i-1))-dist(f.uv[i],f.uv.at(i-1)))<1e-8);
      });
    }
  }
}

// The visible pigment depends on both UV winding and the world-space normal.
function topPigment(faces) {
  const face = faces.reduce((a,b) => a.layer >= b.layer ? a : b);
  const [a,b,c] = face.vertices;
  const nz = (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]);
  const outside = (nz > 0) === (face.frontMaterial === 'front');
  return outside ? model.color : model.reverseColor;
}
assert.deepEqual([first.start,first.end,open.end,flip.end,last.end].map(topPigment),
                 [model.reverseColor,model.color,model.reverseColor,model.color,model.reverseColor]);
console.log('PASS: the Fold Studio importer replayed five steps, both pigments and the original material points.');
