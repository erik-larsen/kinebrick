// The reach of the hanging-tyre rule (Kinematics.bearHangingTyres, the orchestrator's rule of 2026-12-17):
// for each set that stands on the ground (its locomotion record has a ground), the tyres that hang within
// HANGING_BEARS of the ground after the model has settled and bear as if on it, with how far each hangs
// and its radius. Reads the models in omr/; prints a line for each set the rule reaches and a count.
//
//   npx tsx scripts/hanging-tyres.ts
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { loadModel } from './load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

let sets = 0, tyres = 0;
for (const f of readdirSync('data/locomotion').filter((x) => x.endsWith('.json')).sort()) {
  const set = f.replace(/\.json$/, '');
  if (!JSON.parse(readFileSync(`data/locomotion/${f}`, 'utf-8')).ground) continue;
  const file = existsSync(`data/sets/${f}`) ? JSON.parse(readFileSync(`data/sets/${f}`, 'utf-8')).curated?.model : undefined;
  if (!file || !existsSync(file)) continue;
  const { mech, parts } = await loadModel(file, true);
  const kin = new Kinematics(mech, { lifted: false });
  if (!kin.hangingBears.length) continue;
  sets++;
  tyres += kin.hangingBears.length;
  const ground = (i: number) => kin.frameGrounds.get(kin.frameOf[mech.treads[i].body])!;
  console.log(`${set}: ${kin.hangingBears.map((i) => `p${mech.treads[i].part} ${parts[mech.treads[i].part].name}, ${(ground(i) - kin.contactPoint(i)!.y).toFixed(1)} LDU up, radius ${mech.treads[i].radius.toFixed(1)}`).join('; ')}`);
}
console.log(`${tyres} tyres of ${sets} sets bear hanging`);
