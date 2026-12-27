import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { LEAST_TURN_STEP } from '../src/kinematics.ts';

const LOGGING_TRUCK = 'omr/9397-1 Logging Truck.mpd';

// At an end a motor's frame turns in the least steps there are, with only so many tries (see Kinematics.triesLeft).
// Where the parts the free-parts rule holds are asked whether they stop it, the way of the drag so far is turned
// again (see Kinematics.wayAgain): in usual steps, and leaving the frame's tries as they were.
it.skipIf(!existsSync(LOGGING_TRUCK))('the way there is not turned again in the least steps, nor counted as tries (9397)', async () => {
  const { mech, kin } = await loadModel(LOGGING_TRUCK, true);
  const body = mech.bodyOf[125]; // a rear wheel
  const { joint } = kin.parentLink(body)!;
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  const start = kin.jointAngles[joint];
  for (let i = 0; i < 10; i++) expect(kin.turnJoint(joint, 0.12, () => true)).toBeCloseTo(0.12, 6);
  expect(kin.drag.heldJoints.size).toBeGreaterThan(0);
  const end = kin.jointAngles[joint];
  let closings = 0;
  const close = (kin as any).closeLoops;
  (kin as any).closeLoops = (...a: unknown[]) => (closings++, close.apply(kin, a));
  kin.triesLeft = 1;
  const went = kin.turnJoint(joint, 4 * LEAST_TURN_STEP, () => kin.jointAngles[joint] <= end, LEAST_TURN_STEP);
  expect(went).toBeLessThan(LEAST_TURN_STEP);
  expect(kin.jointAngles[joint] - start).toBeCloseTo(1.2, 2);
  expect(closings).toBeLessThan(100);
  // A way again that is refused half-way: the frame's look for its end goes on from the least steps it had come to.
  // Set back to the usual step by it, the 42112's drum never turned back from its end.
  [kin.triesLeft, kin.triesEndedAt] = [0, LEAST_TURN_STEP];
  const back = kin.jointAngles[joint];
  expect((kin as any).wayAgain(joint, -0.5, () => kin.jointAngles[joint] > back - 0.27, LEAST_TURN_STEP)).toBeGreaterThan(-0.3);
  expect([kin.triesLeft, kin.triesEndedAt]).toEqual([0, LEAST_TURN_STEP]);
}, 60_000);
