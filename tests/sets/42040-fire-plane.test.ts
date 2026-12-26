import { existsSync } from 'node:fs';
import { Matrix4, Quaternion } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../../scripts/load-model.ts';

// The 42040 Fire Plane, from the OMR: checked only where omr/ has been downloaded.
const file = 'omr/42040-1 Fire Plane.mpd';

describe.skipIf(!existsSync(file))('42040 Fire Plane', () => {
  // The joystick tilted fore and aft works the elevators, through a crank (p328) and a link (p332)
  // on a friction pin (p331) that turns, stiffly; tilted sideways, the ailerons. Sideways it went
  // on play, and the motion on play turned that pin too: the elevators (p333) swung up to 6 degrees
  // as the ailerons tipped, and came back 2 LDU out.
  it('the elevators stand still while the joystick tilts sideways, their friction pin holding', async () => {
    const { parts, mech, kin } = await loadModel(file, true);
    expect([328, 331, 332, 333, 362].map((p) => parts[p].name)).toEqual(['10197.dat', '2780.dat', '32524.dat', '44294.dat', '32034.dat']);
    const column = mech.bodyOf[362];
    const joint = kin.parentLink(column)!.joint;
    const linkage = [328, 332, 333].map((p) => mech.bodyOf[p]);
    expect(new Set(linkage).size).toBe(3); // the pin turns: held for good, crank and link would be one
    const start = kin.snapshot();
    const before = kin.poses.map((m) => m.clone());
    const turned = (body: number) => {
      const q = new Quaternion().setFromRotationMatrix(new Matrix4().copy(before[body]).invert().multiply(kin.poses[body]));
      return (2 * Math.acos(Math.min(1, Math.abs(q.w))) * 180) / Math.PI;
    };
    for (const way of [1, -1]) {
      kin.restore(start);
      for (const by of [0.45 * way, -0.45 * way]) {
        kin.holdWhatTheDragDoesntNeed(column, () => kin.jointMotion(joint) !== null, joint);
        expect(kin.turnJoint(joint, by)).toBeCloseTo(by, 6);
        kin.letGoAfterDrag();
        for (const body of linkage) expect(turned(body)).toBeLessThan(0.05);
      }
    }
    // It went on play until the ailerons' shafts, drawn 0.01 LDU beside the line they turn on, were put on it
    // (see lineUpTurningSlides).
    expect(kin.onPlay).toBe(0);
  }, 120000);
});
