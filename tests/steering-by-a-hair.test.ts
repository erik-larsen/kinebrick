// The 8466's track rod rolls on its ball joints, which turns the steering wheel (p979) a hair, more the further
// it is steered. Once that hair counted as a way to steer, the rod was spun 1,900 times as fast as the wheel to
// keep the car still, and the wheel stopped at 0.48 radian, its rear link joined (rear-cross-block-on-its-side).
import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

const FILE = 'omr/8466-1 4 X 4 Off-Roader.mpd'; // not packed with the site: skipped where omr/ is not there

it.skipIf(!existsSync(FILE) || !existsSync('ldraw/parts')).each([[979, 1.2], [289, 1.5]])("the 8466 steers by p%i, %d radian each way and back", async (control, by) => {
  const { mech, kin, parts } = await loadModel(FILE, true);
  const body = mech.bodyOf[control];
  const joint = kin.parentLink(body)!.joint;
  const drag = (angle: number) => {
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    let turned = 0;
    for (let i = 0; i < Math.round(by / 0.06); i++) turned += kin.turnJoint(joint, angle, () => kin.atLimit() === null);
    kin.letGoAfterDrag();
    return turned;
  };
  // Every part against the car: the car itself slides a little as its tyres steer.
  const onCar = () => {
    const frame = kin.poses[0].clone().invert();
    return parts.map((p, i) => new Vector3().setFromMatrixPosition(p.matrix).applyMatrix4(kin.poses[mech.bodyOf[i]]).applyMatrix4(frame));
  };
  const start = onCar();
  for (const way of [1, -1]) {
    expect(drag(way * 0.06)).toBeCloseTo(way * by, 6);
    expect(drag(-way * 0.06)).toBeCloseTo(-way * by, 6);
    // Closing leaves up to 2e-6 LDU at the end of the drag out, and the drag back lets that stand (see
    // Kinematics.standingGap); it doesn't add up over ten rounds.
    expect(kin.loopOpening().most).toBeLessThan(1e-5);
    expect(Math.max(...onCar().map((v, i) => v.distanceTo(start[i])))).toBeLessThan(0.5);
  }
}, 240_000);
