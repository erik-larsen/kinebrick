// Decision 670: connectedPairs, grouped by the male part, against every connection paired with every
// other, as it was: the same pairs in the same order on every set's model as the check reads it, and
// the time each takes.
//   npx tsx scripts/perf/connected-pairs-same.ts [set …]
import { connectedPairs } from '../../src/collisions.ts';
import type { Mechanism } from '../../src/mechanism.ts';
import { loadModel } from '../load-model.ts';
import { setModels } from '../readings-agree.ts';

// connectedPairs as it was before decision 670 (tests/connected-pairs.test.ts has the same).
function everyPair(mech: Mechanism): Set<string> {
  const connected = new Set<string>();
  const pairKey = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);
  for (const c of mech.connections) connected.add(pairKey(c.male, c.female));
  for (const a of mech.connections) {
    for (const b of mech.connections) {
      if (a.asked || b.asked) continue;
      if (a.male === b.male && a.female !== b.female && a.kind !== 'stud' && b.kind !== 'stud') connected.add(pairKey(a.female, b.female));
    }
  }
  for (const m of mech.meshes) connected.add(pairKey(mech.gears[m.gearA].part, mech.gears[m.gearB].part));
  for (const a of mech.gears) for (const b of mech.gears) if (a.part !== b.part) connected.add(pairKey(a.part, b.part));
  const rails = mech.roles.flatMap((r, i) => (r === 'rail' ? [i] : []));
  for (const t of mech.treads) for (const r of rails) connected.add(pairKey(t.part, r));
  const couplings = mech.roles.flatMap((r, i) => (r === 'coupling' || r === 'magnet' ? [i] : []));
  for (const a of couplings) for (const b of couplings) if (a !== b) connected.add(pairKey(a, b));
  return connected;
}

const models = setModels(process.argv.slice(2));
let same = 0;
let [oldMs, newMs] = [0, 0];
for (const model of models) {
  const { mech } = await loadModel(model, true);
  let t = performance.now();
  const before = [...everyPair(mech)];
  const a = performance.now() - t;
  t = performance.now();
  const after = [...connectedPairs(mech)];
  const b = performance.now() - t;
  oldMs += a;
  newMs += b;
  const equal = before.length === after.length && before.every((k, i) => k === after[i]);
  if (equal) same++;
  console.log(`${model.replace(/^.*\//, '')}: ${mech.connections.length} connections, ${after.length} pairs, ${equal ? 'the same, in the same order' : 'DIFFERENT'}; ${a.toFixed(1)} ms before, ${b.toFixed(1)} ms after`);
}
console.log(`${same} of ${models.length} models the same, in the same order; ${(oldMs / 1000).toFixed(2)} s before, ${(newMs / 1000).toFixed(2)} s after in all`);
