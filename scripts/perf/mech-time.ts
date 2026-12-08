// How long the reading of a model's mechanism takes in the check's own path (inferMechanism, as
// scripts/digest.ts calls it, with the parts' shapes where the model has a rope), each set's own
// model, best of three; and whether the model has a rope (where hangingParts asks for drums).
//   npx tsx scripts/perf/mech-time.ts 42110 42100
import { readFileSync, readdirSync } from 'node:fs';
import { inferMechanism } from '../../src/mechanism.ts';
import { partShapes } from '../part-shapes.ts';
import { keptPivots, readParts, touchingFor } from '../load-model.ts';

const wanted = process.argv.slice(2);
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
for (const f of readdirSync('data/sets').filter((f) => wanted.some((w) => f.startsWith(w)))) {
  const model = JSON.parse(readFileSync(`data/sets/${f}`, 'utf-8')).curated.model as string;
  const { text, table, parts, paths } = readParts(model, model.startsWith('omr/'));
  const touching = await touchingFor(model, parts, async () => (await partShapes(model, text, parts)).map((s) => s.shape), paths);
  const times: number[] = [];
  let strings = 0;
  for (let k = 0; k < 3; k++) {
    const s = performance.now();
    const mech = inferMechanism(parts, table, roles, paths, new Set(), false, keptPivots(model, parts, table, roles), new Set(), touching);
    times.push(performance.now() - s);
    strings = mech.strings.length;
  }
  console.log(`${f.replace('.json', '')}\t${parts.length} parts\t${strings} strings\tshapes ${touching.shapes ? 'yes' : 'no'}\t${Math.round(Math.min(...times))} ms`);
}
