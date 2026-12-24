import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { holdForPush, pushStep } from '../src/push.ts';

// What slides on a model goes along as the model is pushed, where the push would leave it behind (see
// holdDrawersCarried in kinematics.ts). The 42069 Extreme Adventure's tray lies in its boot and slides out of
// it (data/joins/42069-1.json): it stayed on the ground, until it met a panel of the boot 16 LDU on. The 42043
// Arocs' crane arm has an extension on a rack, which came 41 LDU out of it in 60, the pinion turning.
const cases = [
  { set: "the 42069's tray", model: 'omr/42069-1 Extreme Adventure.mpd', parts: [722, 757] },
  { set: "the 42043's crane arm's extension", model: 'omr/42043-1 Mercedes-Benz Arocs 3245.mpd', parts: [5179, 5177] },
];

describe('a model pushed along', () => {
  for (const { set, model, parts: [drawer, on] } of cases)
    for (const way of [1, -1])
      it.skipIf(!existsSync(model) || !existsSync('ldraw/parts/64782.dat'))(`takes ${set} with it, way ${way}`, async () => {
        const { parts, mech, kin } = await loadModel(model, true);
        const slide = mech.joints.findIndex((j) => j.kind === 'slide' && [j.bodyA, j.bodyB].includes(mech.bodyOf[drawer]) && [j.bodyA, j.bodyB].includes(mech.bodyOf[on]));
        expect(slide).toBeGreaterThanOrEqual(0);
        const own = mech.bodies[0].parts;
        const grab = own.reduce((sum, p) => sum.add(new Vector3().setFromMatrixPosition(parts[p].matrix)), new Vector3()).divideScalar(own.length);
        holdForPush(kin, 0, grab, true);
        const dir = new Vector3(0, 0, way);
        for (let n = 0; n < 5; n++) expect(pushStep(kin, 0, grab, dir, 4, () => kin.atLimit() === null)).toBe('moved');
        expect(grab.clone().applyMatrix4(kin.poses[0]).distanceTo(grab)).toBeGreaterThan(19);
        expect(Math.abs(kin.slideOffset(slide))).toBeLessThan(1e-3);
      }, 120_000);
});
