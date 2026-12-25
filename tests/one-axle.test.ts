import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { holdForPush, pushStep } from '../src/push.ts';

// A model that stands on one axle alone, with nothing else on the ground as it is built, keeps its balance (see
// Kinematics.balances). The 8217 Wasp and the 8204 Sky Flyer are built in flight, on two wheels, their tails 16
// and 49 LDU clear of the ground: a push along the ground tipped them about the axle, until something met the
// ground after 14 and 20 LDU. Needs ldraw/ and omr/.
const sets: [string, number, boolean][] = [
  ['8217-1 The Wasp.mpd', 157, true],
  ['8204-1 Sky Flyer 1.mpd', 113, true],
  // Two wheels, and a nose wheel that hangs a little clear and bears (see Kinematics.bearHangingTyres).
  ['42044-1 Display Team Jet.mpd', 0, false],
  // Two wheels and two slider dishes (see Kinematics.slidersDown).
  ['42045-1 Hydroplane Racer.mpd', 0, false],
];

describe('a model on one axle', () => {
  for (const [name, far, balances] of sets) {
    const file = `omr/${name}`;
    it.skipIf(!existsSync('ldraw/parts') || !existsSync(file))(`${name.split(' ')[0]} ${balances ? 'stays level as it is pushed along, both ways' : 'has more to stand on'}`, async () => {
      const { mech, parts, kin } = await loadModel(file, true);
      expect(kin.balances.length).toBe(balances ? 1 : 0);
      if (!balances) return;
      const at = new Vector3();
      for (const p of mech.bodies[0].parts) at.add(new Vector3().setFromMatrixPosition(parts[p].matrix));
      at.divideScalar(mech.bodies[0].parts.length);
      const start = kin.snapshot();
      for (const way of [1, -1]) {
        holdForPush(kin, 0, at, true);
        for (let gone = 0; gone < far; gone += 2) expect(pushStep(kin, 0, at, new Vector3(0, 0, way), 2, () => true)).toBe('moved');
        const went = at.clone().applyMatrix4(kin.poses[0]).sub(at);
        expect(went.z * way).toBeGreaterThan(far - 0.1);
        expect(Math.hypot(went.x, went.y)).toBeLessThan(0.05);
        expect(new Vector3(0, 1, 0).transformDirection(kin.poses[0]).angleTo(new Vector3(0, 1, 0))).toBeLessThan(1e-4);
        kin.letGoAfterDrag();
        kin.restore(start);
      }
      // Lifted off the ground, it stands on nothing.
      const { Kinematics } = await import('../src/kinematics.ts');
      expect(new Kinematics(mech, { lifted: true }).balances).toEqual([]);
    });
  }
});
