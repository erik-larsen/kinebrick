// The reach of the far tyre rule (Slip.far in src/constraints/tyres.ts) and of the other-frames tier (see
// Kinematics.otherFrames), at its widest: no drag is set, so neither dragRolls nor dragWorks is asked, and
// a drag of the set's may judge fewer. For each set that stands on the ground (its locomotion record has a
// ground): the tyres on the ground of the model's own frame whose upright joint carries two or more tyres
// on the ground and which trail it by more than PARKED_REACH, each with that joint and how far it trails;
// and the sets with more than one frame (two models in one file). Reads the models in omr/; prints a line
// for each set either reaches and a count.
//
//   npx tsx scripts/far-tyres.ts
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { loadModel } from './load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

const DOWN = new Vector3(0, 1, 0);
let farSets = 0, farTyres = 0, frameSets = 0;
for (const f of readdirSync('data/locomotion').filter((x) => x.endsWith('.json')).sort()) {
  const set = f.replace(/\.json$/, '');
  if (!JSON.parse(readFileSync(`data/locomotion/${f}`, 'utf-8')).ground) continue;
  const file = existsSync(`data/sets/${f}`) ? JSON.parse(readFileSync(`data/sets/${f}`, 'utf-8')).curated?.model : undefined;
  if (!file || !existsSync(file)) continue;
  const { mech, parts } = await loadModel(file, true);
  const kin = new Kinematics(mech, { lifted: false });
  const frames = new Set(kin.frameOf).size;
  if (frames > 1) frameSets++;
  // How many tyres on the ground each upright joint carries, as tyres.ts counts them.
  const sizes = new Map<number, number>();
  for (const i of kin.contactTreads) {
    if (mech.treads[i].track !== undefined) continue;
    const u = kin.uprightJoint(i);
    if (u) sizes.set(u.joint, (sizes.get(u.joint) ?? 0) + 1);
  }
  const ground = kin.groundBody();
  const far: string[] = [];
  for (const i of kin.contactTreads) {
    const t = mech.treads[i];
    if (t.track !== undefined || kin.frameOf[t.body] !== kin.frameOf[ground > 0 ? ground : 0]) continue;
    const u = kin.uprightJoint(i);
    const p = kin.contactPoint(i);
    if (!u || !p || (sizes.get(u.joint) ?? 0) < 2) continue;
    const axis = t.axis.clone().transformDirection(kin.poses[t.body]);
    const forward = new Vector3().crossVectors(DOWN, axis).normalize();
    const off = p.clone().sub(u.at);
    off.addScaledVector(u.axis, -off.dot(u.axis));
    const trail = Math.abs(off.dot(forward));
    if (trail > kin.parkedReach) far.push(`p${t.part} ${parts[t.part].name} on joint ${u.joint}, ${trail.toFixed(1)} LDU`);
  }
  if (far.length) {
    farSets++;
    farTyres += far.length;
  }
  if (far.length || frames > 1) console.log(`${set}:${far.length ? ` far ${far.join('; ')}` : ''}${frames > 1 ? `${far.length ? ';' : ''} ${frames} frames` : ''}`);
}
console.log(`${farTyres} far tyres of ${farSets} sets; ${frameSets} sets with more than one frame`);
