import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// Whether joints have an exact motion, asked for all at once, is what a search for each answers: on the
// 8848 Power Truck, whose guided racks' gears have none.
describe('turnExactly', () => {
  it('answers as jointMotion does, joint by joint', async () => {
    const { mech } = await loadModel('omr/8848-1 Power Truck.mpd', true);
    const joints = mech.joints.map((_, i) => i).filter((i) => mech.joints[i].kind === 'revolute');
    const full = joints.map((j) => new Kinematics(mech, { lifted: true }).jointMotion(j, false) !== null);
    expect(new Kinematics(mech, { lifted: true }).turnExactly(joints)).toEqual(full);
    expect(full).toContain(false);
    expect(full).toContain(true);
  }, 60_000);
});
