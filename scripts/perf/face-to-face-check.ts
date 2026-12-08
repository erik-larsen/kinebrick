// Decision 672: the check's faceToFace pairs (Collisions.faceToFace on the shapes partShapes makes,
// the parts as read), written to a file, to compare with the viewer's.
//   npx tsx scripts/perf/face-to-face-check.ts <out.json> [set …]
import { writeFileSync } from 'node:fs';
import { Collisions, connectedPairs } from '../../src/collisions.ts';
import { loadModel } from '../load-model.ts';
import { partShapes } from '../part-shapes.ts';
import { setModels } from '../readings-agree.ts';

const [out, ...only] = process.argv.slice(2);
const result: Record<string, [string, number][]> = {};
for (const model of setModels(only)) {
  const loaded = await loadModel(model, /^omr\//.test(model));
  const { parts, mech } = loaded;
  // The model's text as the check reads it (its errata applied), as load-model.ts gives partShapes.
  const known = await partShapes(model, loaded.text, parts);
  const c = new Collisions(parts.map((p, i) => (p.path || mech.roles[i] === 'air hose' ? [] : known[i].shape)), mech.bodyOf, connectedPairs(mech), parts.map((p) => p.matrix), true);
  result[model] = [...c.faceToFace(mech, parts.map((p) => p.matrix))];
  console.log(`${model}: ${result[model].length} face-to-face pairs`);
}
writeFileSync(out, JSON.stringify(result));
