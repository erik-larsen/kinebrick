import { existsSync } from 'node:fs';
import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

// A step on play keeps a model's frame still where it can, as an exact step does (see
// Kinematics.playMotion): its control turned there and back as the check does, holds chosen for
// each way, a model standing on its tracks stays where it stood. Before, the 42100 Excavator's
// bucket motor, all on play, rolled the whole truck 0.97 LDU and turned a friction pin in its
// undercarriage 2 rad for each radian, until two of its parts met; and working the 8272
// Snowmobile's ski arm, on play, tipped the snowmobile, which stands on its one track's line, by
// 0.003 rad, and it didn't come back.
describe('a step on play keeps the frame still', () => {
  const thereAndBack = async (model: string, part: number, turn: number, step: number, freed: number[] = []) => {
    const loaded = await loadModel(model, true);
    const { mech, kin } = freed.length ? loaded.read(loaded.parts, new Set(freed)) : loaded;
    const body = mech.bodyOf[part];
    const joint = kin.parentLink(body)!.joint;
    const frame = new Matrix4().copy(kin.poses[mech.frames![0]]);
    const angles = [...kin.jointAngles];
    kin.onPlay = 0;
    for (const goal of [turn, -turn]) {
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      let went = 0;
      while (Math.abs(went) < Math.abs(goal) - 1e-9) {
        const got = kin.turnJoint(joint, Math.sign(goal) * step);
        went += got;
        if (Math.abs(got) < 1e-9) break;
      }
      expect(Math.abs(went)).toBeCloseTo(Math.abs(goal), 6);
      kin.letGoAfterDrag();
    }
    const moved = Math.max(...kin.poses[mech.frames![0]].elements.map((x, i) => Math.abs(x - frame.elements[i])));
    return { moved, played: kin.onPlay > 0, angles, kin };
  };
  const excavator = 'omr/42100-1 Liebherr R 9800.mpd';
  it.skipIf(!existsSync(excavator))("the 42100 Excavator's bucket motor tilts the bucket without moving the truck or its undercarriage", async () => {
    const { moved, played, angles, kin } = await thereAndBack(excavator, 3237, 0.6, 0.1);
    expect(played).toBe(true);
    expect(moved).toBeLessThan(1e-6);
    for (const j of [43, 46, 47, 49]) expect(Math.abs(kin.jointAngles[j] - angles[j])).toBeLessThan(1e-6);
  });
  const snowmobile = 'omr/8272-1 Snowmobile.mpd';
  it.skipIf(!existsSync(snowmobile))("the 8272 Snowmobile's right ski arm, its hinge pin freed, swings there and back with the snowmobile where it stood", async () => {
    const { moved, played } = await thereAndBack(snowmobile, 9, -0.3, 0.05, [24]);
    expect(played).toBe(true);
    expect(moved).toBeLessThan(1e-6);
  });
});
