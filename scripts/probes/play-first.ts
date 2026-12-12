// A Play row's first steps in Node (the 8110's Play freeze, 2026-12-12): one set's model loaded as the check loads it, the control part's joint held for as the card's Play holds (holdWhatTheDragDoesntNeed with jointMotion, then let go, then held again for the turn), and its first turns of `step` radians timed one by one.
//   npx tsx scripts/probes/play-first.ts <set> <part> [step radians, default 0.05] [turns, default 3]
// For a CPU profile: node --import tsx --cpu-prof --cpu-prof-dir <dir> scripts/probes/play-first.ts …
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { loadModel } from '../load-model.ts';

const [set, partArg, stepArg, turnsArg] = process.argv.slice(2);
const step = Number(stepArg ?? 0.05);
const turns = Number(turnsArg ?? 3);
const data = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8'));
const model: string = data.curated.model;
const t0 = performance.now();
const loaded = await loadModel(model, model.startsWith('omr/'));
const { mech, kin } = loaded;
const loadMs = Math.round(performance.now() - t0);
const part = Number(partArg);
const body = mech.bodyOf[part];
const link = kin.parentLink(body);
if (!link) throw new Error(`p${part} has no parent link`);
const joint = link.joint;
const time = (f: () => unknown) => {
  const t = performance.now();
  const out = f();
  return [Math.round(performance.now() - t), out] as const;
};
const [pressMs, canTurn] = time(() => {
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  const can = kin.jointMotion(joint) !== null;
  kin.letGoAfterDrag();
  return can;
});
if (process.env.KB_PLAYDBG) console.error("hold");
const [holdMs] = time(() => kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint));
const steps: { ms: number; turned: number; played: boolean }[] = [];
for (let i = 0; i < turns; i++) {
  if (process.env.KB_PLAYDBG) console.error(`step ${i}`);
  const [ms, turned] = time(() => kin.turnJoint(joint, step));
  steps.push({ ms, turned: Number(turned), played: (kin as any).played });
}
const angles = createHash('sha256').update(JSON.stringify([...(kin as any).jointAngles])).digest('hex').slice(0, 16);
const poses = createHash('sha256').update(JSON.stringify(kin.poses.map((m: any) => [...m.elements]))).digest('hex').slice(0, 16);
console.log(JSON.stringify({ set, part, body, joint, angles, poses, kind: mech.joints[joint].kind, bodies: mech.bodies.length, joints: mech.joints.length, loadMs, pressMs, canTurn, holdMs, steps }));
