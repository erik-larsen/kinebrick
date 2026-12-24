// A rack that its gear's mesh alone keeps on the gear (see Mechanism.racksOnGear) stays in step with it
// as it swings (see rolledSlip in src/constraints/gears.ts). The 8848 Power Truck's lever p177 tips its
// body p328 through a crank, a link, gears and two such racks, p114 and p121: each step kept only to
// the speeds at its start, and put back, the lever left the body up to 0.8 LDU out, more at some
// angles than others, and by more the longer the steps.
import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

const file = 'models/8848-Power Truck.mpd';
const LEVER = 177;
const PARTS = [328, 114, 121];

it.skipIf(!existsSync(file) || !existsSync('ldraw/parts'))("the 8848's body comes back from every angle, and stands the same whatever the steps", async () => {
  const { mech, parts } = await loadModel(file, true);
  expect(mech.racksOnGear).toEqual(expect.arrayContaining([114, 121]));
  for (const angle of [0.1, 0.3, 0.55]) {
    const there: Vector3[][] = [];
    for (const step of [0.05, 0.01]) {
      const kin = new Kinematics(mech);
      const at = () => PARTS.map((p) => new Vector3().setFromMatrixPosition(kin.poses[mech.bodyOf[p]].clone().multiply(parts[p].matrix)));
      const body = mech.bodyOf[LEVER];
      const joint = kin.parentLink(body)!.joint;
      const turn = (by: number) => {
        const steps = Math.round(Math.abs(by) / step);
        let went = 0;
        for (let i = 0; i < steps; i++) went += kin.turnJoint(joint, by / steps);
        return went;
      };
      const start = at();
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      expect(turn(angle)).toBeCloseTo(angle, 6);
      there.push(at());
      expect(there.at(-1)![0].distanceTo(start[0])).toBeGreaterThan(10);
      expect(turn(-angle)).toBeCloseTo(-angle, 6);
      at().forEach((p, i) => expect(p.distanceTo(start[i])).toBeLessThan(0.001));
    }
    there[0].forEach((p, i) => expect(p.distanceTo(there[1][i])).toBeLessThan(0.001));
  }
}, 120_000);
