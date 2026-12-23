import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../../scripts/load-model.ts';
import { Kinematics } from '../../src/kinematics.ts';

// The 42100 Excavator's bucket motor (its gear p3237) turns on play. Closing its loops after a step moved
// none of the 262 bodies the step left still, and closing them again with those held (closeQuietly in
// src/kinematics.ts) was nearly always put back, and took a quarter of the step's time.
const model = 'omr/42100-1 Liebherr R 9800.mpd';
it.skipIf(!existsSync(model))("the 42100's bucket motor turns on play without its loops being closed twice each step", async () => {
  const { mech, kin: loaded } = await loadModel(model, true);
  const kin = new Kinematics(mech, { lifted: false });
  kin.scrub = loaded.scrub;
  const inside = kin as unknown as { closingQuietly: boolean; closeLoopsHeld(keep: number): number };
  const close = inside.closeLoopsHeld;
  const closings = { usual: 0, quiet: 0 };
  inside.closeLoopsHeld = function (keep) {
    closings[inside.closingQuietly ? 'quiet' : 'usual']++;
    return close.call(kin, keep);
  };
  const body = mech.bodyOf[3237];
  const joint = kin.parentLink(body)!.joint;
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  for (let n = 0; n < 6; n++) expect(kin.turnJoint(joint, 0.1)).toBeCloseTo(0.1, 6);
  expect(kin.onPlay).toBeGreaterThan(0);
  expect(closings.usual).toBeGreaterThan(10);
  expect(closings.quiet).toBeLessThan(closings.usual / 2);
}, 120000);
