import { existsSync, readdirSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

// A step on play keeps a model's frame still where it can, as an exact step does (see
// Kinematics.playMotion), but not where what's driven carries a tyre on the ground. Each control
// is turned there and back as the check does, the holds chosen for each way.
describe('a step on play keeps the frame still where it can', () => {
  const omr = (set: string) => (existsSync('omr') ? readdirSync('omr').find((f) => f.startsWith(`${set} `)) : undefined);
  const thereAndBack = async (model: string, part: number, turn: number, step: number) => {
    const loaded = await loadModel(`omr/${model}`, true);
    const { mech, kin } = loaded;
    const body = mech.bodyOf[part];
    const joint = kin.parentLink(body)!.joint;
    const frame = new Matrix4().copy(kin.poses[mech.frames![0]]);
    kin.onPlay = 0;
    let most = 0;
    for (const goal of [turn, -turn]) {
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      let went = 0;
      while (Math.abs(went) < Math.abs(goal) - 1e-9) {
        const got = kin.turnJoint(joint, Math.sign(goal) * step);
        went += got;
        most = Math.max(most, new Vector3().setFromMatrixPosition(kin.poses[mech.frames![0]]).distanceTo(new Vector3().setFromMatrixPosition(frame)));
        if (Math.abs(got) < 1e-9) break;
      }
      expect(Math.abs(went)).toBeCloseTo(Math.abs(goal), 6);
      kin.letGoAfterDrag();
    }
    const back = new Vector3().setFromMatrixPosition(kin.poses[mech.frames![0]]).distanceTo(new Vector3().setFromMatrixPosition(frame));
    return { most, back, onPlay: kin.onPlay };
  };
  const hovercraft = omr('42120-1');
  it.skipIf(!hovercraft)("the 42120's steering knob, mostly on play, steers without moving the hovercraft", async () => {
    // Before, the whole model slid 27 LDU and turned 0.28 rad for 0.3 rad of the knob.
    const { most, onPlay } = await thereAndBack(hovercraft!, 461, 0.3, 0.05);
    // 0.575 of the 0.6 there and back; 0.375 since the first steps go by an exact motion with a coarser cut
    // for doubled links (see motionPastLock), every joint turning as before.
    expect(onPlay).toBeGreaterThan(0.3);
    expect(most).toBeLessThan(1e-6);
  });
  const truck = omr('42078-1');
  it.skipIf(!truck)("the 42078's front wheel, rolled by hand past a step on play, rolls the truck there and back", async () => {
    // Kept still on play, the wheel went on turning in place for 0.4 rad and the truck came back 25 LDU short.
    const { most, back } = await thereAndBack(truck!, 512, -1.5, 0.1);
    expect(most).toBeGreaterThan(90);
    expect(back).toBeLessThan(5);
  });
  const excavator = omr('42100-1');
  it.skipIf(!excavator)("the 42100 Excavator's bucket motor, all on play, tilts the bucket without moving the truck on its tracks", async () => {
    // Where the tracked models stand (decision 368), the motor rolled the truck 0.97 LDU and turned it
    // 0.025 rad for each radian, and swung a pin in its undercarriage round until two parts met.
    const { most, back, onPlay } = await thereAndBack(excavator!, 3237, 0.6, 0.1);
    expect(onPlay).toBeGreaterThan(0.5);
    expect(most).toBeLessThan(1e-6);
    expect(back).toBeLessThan(1e-6);
  });
});
