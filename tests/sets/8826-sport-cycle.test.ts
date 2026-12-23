import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../../scripts/load-model.ts';
import { Kinematics } from '../../src/kinematics.ts';

// The 8826 ATX Sport Cycle's raked handlebars (p76), turned on the ground, lean it, rock the beam its rear
// wheels are on, and roll it a little. They stopped dead near 0.55 radian, where rounding alone had the
// model rolled 16,000 times as fast as they turn (see spinsAlone in src/kinematics.ts). Turned and turned
// back, the beam stood 0.18 degrees off level and the rear tyres up to 0.16 LDU off the ground (see
// settleRocking), and the model 0.5 LDU on, its wheels nearly a degree round (see motionHalfway).
const model = 'omr/8826-1 ATX Sport Cycle.mpd';
it.skipIf(!existsSync(model)).each([[0.1, 1], [0.1, -1], [0.035, 1], [0.01, -1]])("the 8826's handlebars, turned 0.8 radian on the ground in steps of %f (way %i) and back, leave it as it stood", async (by, way) => {
  const { mech, kin: loaded } = await loadModel(model, true);
  const kin = new Kinematics(mech, { lifted: false });
  kin.scrub = loaded.scrub;
  const body = mech.bodyOf[76];
  const joint = kin.parentLink(body)!.joint;
  const turns = () => mech.joints.map((_, j) => (kin.revoluteTurn(j) * 180) / Math.PI);
  const heights = () => kin.contactTreads.map((i) => kin.contactPoint(i)!.y);
  const [turns0, heights0, frame0] = [turns(), heights(), kin.poses[0].elements.slice()];
  const within = () => kin.atLimit() === null;
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  const steps = Math.round(0.8 / by);
  let went = 0;
  for (let n = 0; n < steps; n++) went += kin.turnJoint(joint, way * by, within);
  expect(went).toBeCloseTo(way * by * steps, 6);
  const rear = mech.joints.findIndex((j) => [j.bodyA, j.bodyB].includes(mech.bodyOf[26]) && [j.bodyA, j.bodyB].includes(0));
  expect(Math.abs(turns()[rear] - turns0[rear])).toBeGreaterThan(5); // it rocks
  for (const y of heights().map((h, i) => h - heights0[i])) expect(Math.abs(y)).toBeLessThan(0.001);
  for (let n = 0; n < steps; n++) kin.turnJoint(joint, -way * by, within);
  for (const t of turns().map((x, j) => x - turns0[j])) expect(Math.abs(t)).toBeLessThan(0.05);
  for (const x of kin.poses[0].elements.map((e, i) => e - frame0[i])) expect(Math.abs(x)).toBeLessThan(0.05);
});
