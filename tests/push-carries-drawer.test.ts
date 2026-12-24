import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { holdForPush, pushStep } from '../src/push.ts';

// The 42069 Extreme Adventure's tray lies in its boot and slides out of it (data/joins/42069-1.json), an air
// tee turning on it. With that tee it counted as nothing the car carries (see drawerOn in kinematics.ts): the
// car, pushed along, went and the tray stayed on the ground, until it met a panel of the boot 16 LDU on.
const car = 'omr/42069-1 Extreme Adventure.mpd';
const ready = existsSync(car) && existsSync('ldraw/parts/64782.dat');

describe.skipIf(!ready)('a model pushed along', () => {
  it.each([1, -1])("takes the 42069's tray with it, way %i", async (way) => {
    const { parts, mech, kin } = await loadModel(car, true);
    const tray = mech.joints.findIndex((j) => j.kind === 'slide' && [j.bodyA, j.bodyB].includes(mech.bodyOf[722]) && [j.bodyA, j.bodyB].includes(mech.bodyOf[757]));
    expect(tray).toBeGreaterThanOrEqual(0);
    const own = mech.bodies[0].parts;
    const grab = own.reduce((sum, p) => sum.add(new Vector3().setFromMatrixPosition(parts[p].matrix)), new Vector3()).divideScalar(own.length);
    holdForPush(kin, 0, grab, true);
    const dir = new Vector3(0, 0, way);
    for (let n = 0; n < 15; n++) expect(pushStep(kin, 0, grab, dir, 4, () => kin.atLimit() === null)).toBe('moved');
    expect(grab.clone().applyMatrix4(kin.poses[0]).distanceTo(grab)).toBeGreaterThan(59);
    expect(Math.abs(kin.slideOffset(tray))).toBeLessThan(1e-3);
  }, 60_000);
});
