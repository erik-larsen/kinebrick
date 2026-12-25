// Let go, the 8110 Unimog's four springs hovered 0.012 to 0.02 LDU out without end, a second a step: one within
// SPRING_REST of home was not asked to stay there, and was pushed out as the others came in (see
// Kinematics.springTargets), and a step that moved nothing counted as one that did (see SETTLE_STILL).
import { existsSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

const unimog = existsSync('omr') ? readdirSync('omr').filter((f) => f.startsWith('8110-1')).map((f) => `omr/${f}`)[0] : undefined;
it.skipIf(!unimog || !existsSync('ldraw/parts'))("the 8110's axle arm p1096, dragged and let go, comes home and its springs stop", async () => {
  const { mech, kin: loaded } = await loadModel(unimog!, true);
  const kin = new Kinematics(mech, { lifted: false });
  kin.scrub = loaded.scrub;
  const body = mech.bodyOf[1096];
  const { joint } = kin.parentLink(body)!;
  const allowed = () => kin.atLimit() === null;
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  for (let i = 0; i < 10 && kin.turnJoint(joint, 0.02, allowed); i++);
  expect(kin.springsOut()).toBeGreaterThan(20);
  kin.letGoAfterDrag();
  let steps = 0;
  for (; steps < 80 && kin.settleStep(1 / 30, allowed) > 0; steps++);
  expect(steps).toBeLessThan(80);
  expect(kin.springsOut()).toBeLessThan(0.02);
}, 600_000); // 100 s on the Mac, past 240 on GitHub
