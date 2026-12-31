// The 42122 Jeep Wrangler's steering linkage fits exactly only as built. Turned in steps of 0.02 radian or
// less, as a slow drag on the page turns it, its gear (p85) went one step and stuck both ways: the one exact
// motion left swung the front axle's hinges 6.5 times as fast, which counts as a dead point. In steps of 0.03
// it steered on play.
import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

const FILE = 'omr/42122-1 Jeep Wrangler.mpd'; // not packed with the site: skipped where omr/ is not there

it.skipIf(!existsSync(FILE) || !existsSync('ldraw/parts'))("the 42122's gear steers however slowly it is dragged, and goes back", async () => {
  const { mech } = await loadModel(FILE, true);
  const body = mech.bodyOf[85];
  for (const step of [0.005, 0.01, 0.02, 0.03]) for (const way of [1, -1]) {
    const kin = new Kinematics(mech);
    const joint = kin.parentLink(body)!.joint;
    const drag = (by: number, most: number) => {
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      let turned = 0;
      for (let i = 0; i < Math.round(most / Math.abs(by)); i++) {
        const went = kin.turnJoint(joint, by, () => kin.atLimit() === null);
        turned += went;
        if (Math.abs(went) < Math.abs(by) - 1e-9) break;
      }
      kin.letGoAfterDrag();
      return Math.abs(turned);
    };
    const start = kin.poses.map((p) => p.clone());
    expect(drag(way * step, 0.24), `steps of ${way * step}`).toBeCloseTo(0.24, 2);
    expect(drag(-way * step, 0.24), `back in steps of ${step}`).toBeCloseTo(0.24, 2);
    const off = Math.max(...kin.poses.flatMap((p, b) => mech.bodies[b].parts.length ? p.elements.map((x, i) => Math.abs(x - start[b].elements[i])) : []));
    expect(off).toBeLessThan(0.01);
  }
}, 120000);

// Its shock absorber p198, turned the same way, comes to such a jump at 0.16 radian, which is its dead point: taken on by
// play, it moved its springs, and stayed 4.80 LDU out once let go. It stops there instead, however slowly it is dragged, its
// springs hardly moved, and comes home. (What they had moved before then was the steps' own error, 0.12 LDU in steps of 0.02
// radian and less the smaller they were: by the motion halfway through each step it is a third of that, and falls off faster.)
it.skipIf(!existsSync(FILE) || !existsSync('ldraw/parts'))("the 42122's shock absorber, dragged and let go, comes home", async () => {
  const { mech, kin: loaded } = await loadModel(FILE, true);
  for (const step of [0.02, 0.01, 0.005, 0.0025]) {
    const kin = new Kinematics(mech, { lifted: false });
    kin.scrub = loaded.scrub;
    const body = mech.bodyOf[198];
    const joint = kin.parentLink(body)!.joint;
    const springs = mech.joints.flatMap((j, i) => (j.spring && j.kind === 'slide' ? [i] : []));
    const out = () => Math.max(...springs.map((j) => Math.abs(kin.slideOffset(j))));
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    for (let i = 0; i < Math.round(0.24 / step); i++) if (!kin.turnJoint(joint, -step, () => kin.atLimit() === null)) break;
    expect(kin.jointAngles[joint], `in steps of ${step}`).toBeCloseTo(-0.16, 3);
    kin.letGoAfterDrag();
    expect(out(), `in steps of ${step}`).toBeLessThan(0.05);
    for (let i = 0; i < 300; i++) if (!kin.settleStep(1 / 30, () => kin.atLimit() === null)) break;
    expect(out(), `in steps of ${step}`).toBeLessThan(0.02);
  }
}, 120000);
