// Where the loop pass's verdict (see holdLoops: holds kept, let go for their detour, or none held) differs from pose to pose (the orchestrator's question of 2026-12-12): a set's standing body pushed along the ground as a roll pushes it, 1 LDU a step, and every `every` LDU a press made afresh there with kept answers off, its verdict printed.
//   npx tsx scripts/probes/verdict-poses.ts <set> [every, default 20] [most, default 300]
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { Kinematics } from '../../src/kinematics.ts';
import { holdForPush, pointDirections, pushStep } from '../../src/push.ts';
import { loadModel } from '../load-model.ts';

const [set, everyArg, mostArg] = process.argv.slice(2);
const every = Number(everyArg ?? 20);
const most = Number(mostArg ?? 300);
const data = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8'));
const model: string = data.curated.model;
const loaded = await loadModel(model, model.startsWith('omr/'));
const { mech, kin } = loaded;
const k = kin as unknown as Record<string, any>;
const body = kin.groundBody() > 0 ? kin.groundBody() : 0;
const part = mech.bodies[body].parts[0];
const local = new Vector3().setFromMatrixPosition(loaded.parts[part].matrix);
const grab = local.clone();
const tread = mech.treads[kin.contactTreads[0]];
const axis = tread.axis.clone().transformDirection(kin.poses[tread.body]);
const dir = new Vector3(0, 1, 0).cross(axis).normalize();
const verdict = () => {
  Kinematics.keptAnswers = false;
  const ways = holdForPush(kin, body, grab);
  Kinematics.keptAnswers = true;
  const d = Kinematics.lastLoopDetour;
  return { ways, held: k.drag.held.size, detour: d ? Math.round((d.held / d.loose) * 1000) / 1000 : null, chosen: d?.chosen ?? 0 };
};
let went = 0;
console.log(JSON.stringify({ set, at: 0, ...verdict() }));
while (went < most) {
  holdForPush(kin, body, grab);
  let n = 0;
  for (; n < every; n++) if (pushStep(kin, body, grab, dir, 1) !== 'moved') break;
  went += n;
  console.log(JSON.stringify({ set, at: went, ...verdict() }));
  if (n < every) break;
}
