import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// A slide's end is judged on the pose with the step's loops closed (END_CLOSE, the orchestrator's form B
// of 2026-12-18): the 42112 Concrete Mixer Truck's pistons rise on their cams to 9.98 of their 10 LDU, and
// a step near a lobe's top, which passed the end to first order, held them at it, and the roll stopped.
// Needs the library in ldraw/ and the models in omr/.
const truck = 'omr/42112-1 Concrete Mixer Truck.mpd';
const ready = existsSync('ldraw/parts') && existsSync(truck);

const roller = async () => {
  const { mech } = await loadModel(truck, true);
  const kin = new Kinematics(mech, { lifted: false });
  const body = mech.bodyOf[688];
  const joint = kin.parentLink(body)!.joint;
  const hold = () => {
    kin.drag.turning = { grabbed: body, joint };
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  };
  hold();
  return { kin, joint, hold };
};

describe('slide ends judged with the loops closed', () => {
  it.skipIf(!ready)("the 42112's roll goes on past its pistons' ends, steps made only once (12 of 0.105 rad)", async () => {
    const { kin, joint } = await roller();
    let went = 0;
    for (let k = 0; k < 12; k++) went += kin.turnJoint(joint, 0.105);
    expect(went).toBeCloseTo(12 * 0.105, 6);
  }, 120_000);
  it.skipIf(!ready).each([0.08, 0.09, 0.1, 0.105, 0.11, 0.12, 0.13, 0.15])("the 42112's roll goes its whole 31.5 rad in steps of %s, holds chosen again after a short step, as the viewer's motor does", async (step) => {
    const { kin, joint, hold } = await roller();
    const n = Math.floor(31.5 / step);
    let went = 0;
    for (let k = 0; k < n; k++) {
      let w = kin.turnJoint(joint, step);
      if (Math.abs(w - step) > 1e-9) {
        hold();
        w += kin.turnJoint(joint, step - w);
      }
      went += w;
    }
    expect(went).toBeCloseTo(n * step, 6);
  }, 300_000);
});
