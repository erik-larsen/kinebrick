// A probe, never to be merged: why a steering left set turns as another function tips the model over its steered tyres
// (the 42081's function 4), and how much its tyres must be let rise, or scrub, for the steering to stay.
//   npx tsx scripts/steering-creep.ts <set...>
// No contacts are asked about, so a turn may go through what would stop it. For each of: the steering straight, half over and
// over, both ways; the other function, both ways; and the tyres' limits as they are, each looser, and both: one motion for the
// control, with the drag's holds chosen afresh, and then the function played in small steps. Printed for each:
//   steering  how far the steering's control goes (rad) for each radian of the function's control
//   tyre      up, sideways and along, the most of any tyre on the ground (LDU for each radian), and up as a share of along
import { Vector3 } from 'three';
import { readFileSync } from 'node:fs';
import { Kinematics, setLift } from '../src/kinematics.ts';
import { loadModel } from './load-model.ts';

// Each set's steering function, and those that tip its model on the ground (numbers from 1, as on the card).
const ROWS: Record<string, [number, number[]]> = { '42081-1': [1, [4]], '42050-1': [2, [4]] };
const LIMITS: [string, number, number | null][] = [
  ['as it is', 0.05, null],
  ['rise 0.075', 0.075, null],
  ['rise 0.1', 0.1, null],
  ['rise 0.2', 0.2, null],
  ['rise 1', 1, null],
  ['rise 20', 20, null],
  ['scrub 0.1', 0.05, 0.1],
  ['scrub 0.5', 0.05, 0.5],
  ['scrub 20', 0.05, 20],
  ['both 20', 20, 20],
];
const STEP = 0.0873; // rad of the control, 5 degrees
const STEPS = 24;

const f = (x: number, digits = 4) => (Math.abs(x) < 5 * 10 ** -(digits + 1) ? '0' : x.toFixed(digits));

for (const set of process.argv.slice(2)) {
  const row = ROWS[set];
  if (!row) {
    console.log(`${set}: no rows named here`);
    continue;
  }
  const { curated, generated } = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8'));
  const model = await loadModel(curated.model, true);
  const { mech } = model;
  const control = (fn: number) => {
    const c = curated.functions[fn - 1].control;
    return Number(/^p(\d+)/.exec(Array.isArray(c) ? c[0] : c)![1]);
  };
  const [steerFn, others] = row;
  const fresh = () => {
    const kin = new Kinematics(mech);
    kin.scrub = model.kin.scrub;
    return kin;
  };
  const jointOf = (kin: Kinematics, part: number) => kin.parentLink(mech.bodyOf[part])!.joint;
  const hold = (kin: Kinematics, part: number) => kin.holdWhatTheDragDoesntNeed(mech.bodyOf[part], () => kin.jointMotion(jointOf(kin, part)) !== null, jointOf(kin, part));
  const steering = control(steerFn);
  const [one, other] = generated.functions[steerFn - 1].turned[0] as [number, number];
  console.log(`\n== ${set}: steering p${steering}, its way ${one} to ${other} rad; scrub allowed ${model.kin.scrub}; on the ground ${fresh().contactTreads.length} tyres`);

  for (const over of [0, one / 2, one * 0.9, other * 0.9]) {
    const set1 = fresh();
    hold(set1, steering);
    let went = 0;
    while (Math.abs(over - went) > 1e-9) {
      const step = Math.sign(over - went) * Math.min(0.035, Math.abs(over - went));
      const by = set1.turnJoint(jointOf(set1, steering), step);
      went += by;
      if (Math.abs(by - step) > 1e-9) break;
    }
    set1.letGoAfterDrag();
    const state = set1.snapshot();
    console.log(`\n-- steering ${f(went, 3)} of ${f(over, 3)} rad over; loops open at most ${f(set1.loopOpening().most)} LDU`);

    for (const fn of others) {
      const part = control(fn);
      for (const way of [1, -1]) {
        for (const [name, rise, scrub] of LIMITS) {
          setLift(rise);
          const kin = fresh();
          if (scrub !== null) kin.scrub = scrub;
          kin.restore(state);
          const [joint, steers] = [jointOf(kin, part), jointOf(kin, steering)];
          hold(kin, part);
          const m = kin.jointMotion(joint);
          const head = `f${fn} ${way > 0 ? '+' : '-'} ${name.padEnd(10)}`;
          if (!m) {
            console.log(`${head} no motion; scrub needed ${kin.scrubNeeded === null ? 'none' : f(kin.scrubNeeded)}`);
            continue;
          }
          const c = kin.jointRate(m, joint);
          const tyres = kin.contactTreads.map((i) => {
            const t = mech.treads[i];
            const at = kin.contactPoint(i)!;
            const axle = t.axis.clone().transformDirection(kin.poses[t.body]);
            const side = new Vector3(axle.x, 0, axle.z).normalize();
            const along = new Vector3(-side.z, 0, side.x);
            const touch = kin.pointVelocity(m, t.body, at).divideScalar(c);
            const hub = kin.pointVelocity(m, t.body, t.center.clone().applyMatrix4(kin.poses[t.body])).divideScalar(c);
            return { part: t.part, up: touch.y, side: touch.dot(side), slip: touch.dot(along), along: hub.dot(along) };
          });
          const most = (k: 'up' | 'side' | 'slip' | 'along') => Math.max(0, ...tyres.map((t) => Math.abs(t[k])));
          const played = [0, 0];
          const before = [kin.jointAngles[joint], kin.jointAngles[steers]];
          for (let k = 0; k < STEPS; k++) if (Math.abs(kin.turnJoint(joint, way * STEP)) < STEP - 1e-9) break;
          played[0] = kin.jointAngles[joint] - before[0];
          played[1] = kin.jointAngles[steers] - before[1];
          console.log(`${head} steering ${f(kin.jointRate(m, steers) / c, 5)}; tyre up ${f(most('up'))} sideways ${f(most('side'))} slipping ${f(most('slip'))} along ${f(most('along'))}, up/along ${f(most('up') / Math.max(1e-9, most('along')))}; least scrub ${f((kin as unknown as { leastScrub: number }).leastScrub)}; played ${f(played[0], 3)}: steering ${f(played[1], 5)}, loops ${f(kin.loopOpening().most)}`);
          if (name === 'as it is' || name === 'both 20') console.log(`      each tyre, up/sideways/along: ${tyres.map((t) => `p${t.part} ${f(t.up)}/${f(t.side)}/${f(t.along)}`).join('  ')}`);
        }
        setLift(0.05);
      }
    }
  }
}
console.log('END');
