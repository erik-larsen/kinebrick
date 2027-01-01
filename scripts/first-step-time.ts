// A measure, never to be merged: what the first step of a drag costs, hold by hold, for the 8110's rear wheel
// (tests/faster-first-step.test.ts): npx tsx scripts/first-step-time.ts 8110-1
// Each round is a mechanism's first press, on a Kinematics of its own; the first two rounds are thrown away (the compiler's).
// `look`: on the ground suspensions' code, the question whether the way left with the springs held turns anything wildly.
import { readFileSync } from 'node:fs';
import { Kinematics } from '../src/kinematics.ts';
import { loadPinsAsDrawn } from '../tests/pins-as-drawn.ts';

const [PART, ROUNDS, WILD] = [648, 32, 50];
const { model } = JSON.parse(readFileSync(`data/sets/${process.argv[2] ?? '8110-1'}.json`, 'utf-8')).curated;
const { mech, kin: first } = await loadPinsAsDrawn(model);
const wheel = mech.bodyOf[PART];
const all: Record<string, number[]> = { hold: [], look: [], turn: [], whole: [] };
let counts = '';
for (let round = 0; round < ROUNDS; round++) {
  const kin = new Kinematics(mech);
  kin.scrub = first.scrub;
  const { joint } = kin.parentLink(wheel)!;
  const ask = kin.jointMotion.bind(kin);
  // Asked with play === false: in a wheel's hold only the look does so.
  let look = 0;
  let asked = 0;
  kin.jointMotion = (j: number, play = true) => {
    const t = performance.now();
    const m = ask(j, play);
    if (!play) {
      if (m) mech.joints.some((_, k) => k !== j && Math.abs(kin.jointRate(m, k)) > WILD);
      look += performance.now() - t;
      asked++;
    }
    return m;
  };
  const before = { ...kin.searchStats };
  const t0 = performance.now();
  kin.holdWhatTheDragDoesntNeed(wheel, () => kin.jointMotion(joint) !== null, joint);
  const t1 = performance.now();
  const went = kin.turnJoint(joint, 0.035);
  const t2 = performance.now();
  counts = `searched ${kin.searchStats.worked - before.worked}, used again ${kin.searchStats.reused - before.reused} (hold and step), looks ${asked}, went ${went.toFixed(4)}`;
  if (round < 2) continue;
  for (const [k, v] of Object.entries({ hold: t1 - t0, look, turn: t2 - t1, whole: t2 - t0 })) all[k].push(v);
}
const line = (list: number[]) => {
  const s = list.slice().sort((a, b) => a - b);
  return `middle ${s[s.length >> 1].toFixed(2)} ms, least ${s[0].toFixed(2)}, most ${s[s.length - 1].toFixed(2)}`;
};
console.log(counts);
for (const [k, v] of Object.entries(all)) console.log(`${k.padEnd(6)} ${line(v)}`);
