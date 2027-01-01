import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// A steering left set stays so while another function tips the model over its steered tyres (see
// holdSteeringTipped): the 42081 Concept Wheel Loader ZEUX, steered and then its back lifted, steered itself on
// by 0.0132 radian at half over and by 0.0266 at its end.
const ZEUX = 'omr/42081-1 Volvo Concept Wheel Loader ZEUX.mpd';
it.skipIf(!existsSync(ZEUX) || !existsSync('ldraw/parts'))('the 42081, its back lifted on the ground, keeps its steering where it was set', async () => {
  const model = await loadModel(ZEUX, true);
  const { mech } = model;
  const [knob, lift] = [559, 294].map((p) => mech.bodyOf[p]);
  const play = (over: number) => {
    const kin = new Kinematics(mech);
    kin.scrub = model.kin.scrub;
    const turn = (body: number, by: number) => {
      const { joint } = kin.parentLink(body)!;
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      let went = 0;
      while (went < Math.abs(by) - 1e-9) {
        const step = Math.min(0.0873, Math.abs(by) - went);
        const now = Math.abs(kin.turnJoint(joint, Math.sign(by) * step));
        went += now;
        if (now < step - 1e-9) break;
      }
      const holds = kin.drag.steeringHeld.size;
      kin.letGoAfterDrag();
      return { went, holds };
    };
    const steering = kin.parentLink(knob)!.joint;
    const set = over ? turn(knob, over).went : 0;
    const from = kin.jointAngles[steering];
    const lifted = turn(lift, 2.095);
    return { set, ...lifted, crept: Math.abs(kin.jointAngles[steering] - from), loops: kin.loopOpening().most };
  };
  for (const over of [0.585, -1.17]) {
    const r = play(over);
    expect(r.set).toBeCloseTo(Math.abs(over), 6);
    expect(r.went).toBeCloseTo(2.095, 6);
    expect(r.crept).toBeLessThan(1e-6);
    expect(r.loops).toBeLessThan(0.01);
    expect(r.holds).toBeGreaterThan(0);
  }
  // Steered straight, the lift turns no steering and nothing is held for it.
  expect(play(0)).toMatchObject({ set: 0, holds: 0 });
});
