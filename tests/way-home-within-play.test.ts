// What takes no play (gears, couplings, strings) stays within what a step may leave it, 0.001 LDU, on the springs' way
// home as at rest. Part of the way between two kept poses left the 42096 Porsche 911 RSR's couplings 0.049 LDU off.
// And it comes home as its springs bring it, not from pose to pose: in 18 steps, not in 3 (in 34 where it went by its kept poses, a fifth of the way each).
import { existsSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

const omr = existsSync('omr') ? readdirSync('omr') : [];
const file = (set: string) => omr.filter((f) => f.startsWith(set)).map((f) => `omr/${f}`)[0] ?? '';
it.skipIf(!existsSync('ldraw/parts') || !file('42096-1') || !file('42029-1')).each([['42096-1', 59, -1, 15], ['42029-1', 515, -1, 5]])('%s: the arm p%i dragged %d and let go', async (set, part, way, least) => {
  const { mech, kin: built } = await loadModel(file(set), true);
  const kin = new Kinematics(mech, { lifted: false });
  kin.scrub = built.scrub;
  const body = mech.bodyOf[part];
  const { joint } = kin.parentLink(body)!;
  const allowed = () => kin.atLimit() === null;
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  for (let i = 0; i < 10 && kin.turnJoint(joint, way * 0.02, allowed); i++);
  expect(kin.springsOut()).toBeGreaterThan(1);
  kin.letGoAfterDrag();
  let steps = 0;
  for (; steps < 120 && kin.settleStep(1 / 30, allowed) > 0; steps++) expect(kin.firmOpening()).toBeLessThanOrEqual(0.001);
  expect(steps).toBeGreaterThanOrEqual(least);
  expect(kin.springsOut()).toBeLessThan(0.011);
  expect(kin.firmOpening()).toBeLessThanOrEqual(0.001);
}, 120_000);
