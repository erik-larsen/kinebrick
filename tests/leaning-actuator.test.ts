// The 42131's two blade lift actuators lean 1.49 degrees in their housings, by the play between
// them. Each one's input still turns, on the line its axle has in the housing, and screws the rod out.
import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { threadOpening } from '../src/constraints/screws.ts';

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
// The rods may lag a little on their threads (0.035 LDU in the first radian, 0.27 after 21 radians): that is
// play along their lines, which the lift needs since the set's errata of 24 December 2026 put the blade on
// both its tilt rods and both its push arms. Without those errata the lag was 0.0000. It is kept within
// bounds here on the way out, and is gone when the input is back where it began.
it.skipIf(!existsSync(MODEL) || !existsSync('ldraw/parts'))('their rods go out by the same for each radian, all the way round', async () => {
  const { mech, kin } = await loadModel(MODEL, true);
  const input = mech.bodyOf[4120];
  const joint = kin.parentLink(input)!.joint;
  const slideOf = (rod: number, barrel: number) => mech.joints.findIndex((j) => j.kind === 'slide' && [j.bodyA, j.bodyB].includes(mech.bodyOf[rod]) && [j.bodyA, j.bodyB].includes(mech.bodyOf[barrel]));
  const slide = slideOf(4122, 4121);
  const { lead } = mech.screws.find((s) => s.input === input)!;
  kin.holdWhatTheDragDoesntNeed(input, () => kin.jointMotion(joint) !== null, joint);
  const otherSlide = slideOf(4197, 4196);
  for (let n = 0; n < 7; n++) {
    const before = kin.slideOffset(slide);
    expect(kin.turnJoint(joint, 1)).toBeCloseTo(1, 6);
    expect(Math.abs(Math.abs(kin.slideOffset(slide) - before) - lead / (2 * Math.PI))).toBeLessThan(0.05);
    for (const s of [slide, otherSlide]) expect(threadOpening(kin, s)).toBeLessThan(0.4);
  }
  for (let n = 0; n < 7; n++) expect(kin.turnJoint(joint, -1)).toBeCloseTo(-1, 6);
  for (const s of [slide, otherSlide]) expect(threadOpening(kin, s)).toBeLessThan(0.001);
}, 480_000); // 228 s on the iMac runner (an Intel chip of 2017), which the limit of 240 s left no room for
