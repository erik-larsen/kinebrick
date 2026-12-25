import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { holdForPush, pushStep } from '../src/push.ts';

// A round slider plate that reaches the ground as built holds its model up as a tyre does, and slides freely (see
// Kinematics.slidersDown). The 42045 Hydroplane Racer stands on two tyres on one axle and two such dishes under
// its hull: on the tyres alone, a push along the ground tipped it 1.8 and 2.4 degrees, until its hull met the
// ground after 10 and 12 LDU. Needs ldraw/ and omr/.
const file = 'omr/42045-1 Hydroplane Racer.mpd';
const deg = Math.PI / 180;

describe('a slider plate on the ground', () => {
  it.skipIf(!existsSync('ldraw/parts') || !existsSync(file))('keeps the 42045 level as it is pushed along, both ways', async () => {
    const { mech, kin } = await loadModel(file, true);
    expect(kin.slidersDown.map((s) => s.part)).toEqual([68, 69]);
    for (const s of kin.slidersDown) expect(Math.abs(kin.sliderPoint(s).y - kin.groundY!)).toBeLessThan(1);
    const start = kin.snapshot();
    const at = new Vector3(-20, -60, 0);
    for (const way of [1, -1]) {
      holdForPush(kin, 0, at, true);
      let steps = 0;
      while (steps < 40 && pushStep(kin, 0, at, new Vector3(0, 0, way), 2, () => true) === 'moved') steps++;
      expect(steps).toBe(40);
      const up = new Vector3(0, 1, 0).transformDirection(kin.poses[0]);
      expect(Math.acos(Math.min(1, up.y)) / deg).toBeLessThan(0.05);
      expect(at.clone().applyMatrix4(kin.poses[0]).distanceTo(at)).toBeGreaterThan(75);
      for (const s of kin.slidersDown) expect(kin.sliderPoint(s).y).toBeCloseTo(s.height, 3);
      kin.letGoAfterDrag();
      kin.restore(start);
    }
    // Lifted off the ground, it stands on nothing.
    const { Kinematics } = await import('../src/kinematics.ts');
    expect(new Kinematics(mech, { lifted: true }).slidersDown).toEqual([]);
  });

  // Its two tyres are on one axle, and the dishes keep it from tipping but slide any way: nothing but the drag's
  // least motion keeps it from going sideways. It went 22 LDU aside in 57 and turned 4 degrees.
  it.skipIf(!existsSync('ldraw/parts') || !existsSync(file))('rolls the 42045 straight along by its axle, and back', async () => {
    const { mech, kin } = await loadModel(file, true);
    const wheels = mech.bodyOf[93];
    const { joint } = kin.parentLink(wheels)!;
    const at = new Vector3(-20, -60, 0);
    const gone = () => at.clone().applyMatrix4(kin.poses[0]).sub(at);
    for (const way of [1, -1]) {
      kin.letGoAfterDrag();
      kin.holdWhatTheDragDoesntNeed(wheels, () => kin.jointMotion(joint) !== null, joint);
      expect(kin.turnJoint(joint, way * 1.5)).toBeCloseTo(way * 1.5, 6);
      expect(gone().z).toBeCloseTo(way * 57, 1); // 1.5 radians of a 38 LDU tyre
      expect(Math.abs(gone().x)).toBeLessThan(0.01);
      kin.turnJoint(joint, -way * 1.5);
      expect(gone().length()).toBeLessThan(0.1);
    }
  });
});
