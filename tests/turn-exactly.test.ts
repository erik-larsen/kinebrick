import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// Whether joints have an exact motion, asked for all at once, is what a search for each answers: on the
// 8848 Power Truck, whose guided racks' gears have none.
const MODEL = 'omr/8848-1 Power Truck.mpd';

describe('turnExactly', () => {
  // Skipped where the OMR's files are not on the machine (GitHub's bare checkout).
  it.skipIf(!existsSync(MODEL))('answers as jointMotion does, joint by joint', async () => {
    const { mech } = await loadModel(MODEL, true);
    const joints = mech.joints.map((_, i) => i).filter((i) => mech.joints[i].kind === 'revolute');
    const full = joints.map((j) => new Kinematics(mech, { lifted: true }).jointMotion(j, false) !== null);
    expect(new Kinematics(mech, { lifted: true }).turnExactly(joints)).toEqual(full);
    expect(full).toContain(false);
    expect(full).toContain(true);
  }, 60_000);
});
