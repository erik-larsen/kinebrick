// The 42131's two blade lift actuators lean 1.49 degrees in their housings, by the play between
// them. Each one's input still turns, on the line its axle has in the housing, and screws the rod out.
import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

const MODEL = 'omr/42131-1 Cat D11 Bulldozer.mpd';

it.skipIf(!existsSync(MODEL) || !existsSync('ldraw/parts'))("the 42131's blade lift actuators turn on their inputs", async () => {
  const { mech, parts } = await loadModel(MODEL, true);
  for (const [input, barrel, housing] of [[4120, 4121, 4123], [4195, 4196, 4198]]) {
    expect([parts[input].name, parts[housing].name]).toEqual(['47157.dat', '61904.dat']);
    expect(mech.bodyOf[barrel]).toBe(mech.bodyOf[housing]);
    expect(mech.bodyOf[input]).not.toBe(mech.bodyOf[barrel]);
  }
}, 120_000);

// The screw's line was carried round by the input, 1.49 degrees off the axis it turns on, so the rod went
// out by 1.10 LDU a radian of the input at first and by nothing half a turn on.
it.skipIf(!existsSync(MODEL) || !existsSync('ldraw/parts'))('their rods go out by the same for each radian, all the way round', async () => {
  const { mech, kin } = await loadModel(MODEL, true);
  const [input, rod, barrel] = [4120, 4122, 4121].map((p) => mech.bodyOf[p]);
  const joint = kin.parentLink(input)!.joint;
  const slide = mech.joints.findIndex((j) => j.kind === 'slide' && [j.bodyA, j.bodyB].includes(rod) && [j.bodyA, j.bodyB].includes(barrel));
  const { lead } = mech.screws.find((s) => s.input === input)!;
  kin.holdWhatTheDragDoesntNeed(input, () => kin.jointMotion(joint) !== null, joint);
  for (let n = 0; n < 7; n++) {
    const before = kin.slideOffset(slide);
    expect(kin.turnJoint(joint, 1)).toBeCloseTo(1, 6);
    expect(Math.abs(kin.slideOffset(slide) - before)).toBeCloseTo(lead / (2 * Math.PI), 2);
  }
}, 120_000);
