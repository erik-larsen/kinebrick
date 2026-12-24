import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { motorOutput } from '../src/mechanism.ts';

// A motor turns its output as a knob is turned, also where that output is a crank in a linkage on a frame
// that is itself hinged: pushed instead, as an arm in a linkage is, it took the whole rear frame along.
const omr = existsSync('omr') ? readdirSync('omr') : [];
const forest = omr.find((f) => f.startsWith('42080-1 '));
const truck = omr.find((f) => f.startsWith('9397-1 '));

describe.skipIf(!forest)("the 42080's motor", () => {
  it('turns the crank of the air pump, whose rod slides in its cylinder, and leaves the frames still', async () => {
    const { mech, kin } = await loadModel(`omr/${forest}`, true);
    const crank = motorOutput(mech, 654);
    expect(crank).toBe(mech.bodyOf[650]);
    expect(kin.turnsLikeAKnob(crank)).toBe(true);
    const { joint } = kin.parentLink(crank)!;
    // Where one body's origin is, as seen from another.
    const from = (part: number, against: number) => kin.poses[mech.bodyOf[against]].clone().invert().multiply(kin.poses[mech.bodyOf[part]]);
    const slid = () => from(2059, 653).elements[13]; // along the cylinder, which stands upright as built
    const [rod, frame] = [slid(), from(654, 56)];
    kin.holdWhatTheDragDoesntNeed(crank, () => kin.jointMotion(joint) !== null, joint);
    expect(kin.turnJoint(joint, 1.5)).toBeCloseTo(1.5, 6);
    kin.letGoAfterDrag();
    expect(Math.abs(slid() - rod)).toBeGreaterThan(15);
    from(654, 56).elements.forEach((x, i) => expect(x).toBeCloseTo(frame.elements[i], 6));
  });
});

describe.skipIf(!truck)("the 9397's motor", () => {
  it('is itself no knob where its case hangs on its output', async () => {
    const { mech, kin } = await loadModel(`omr/${truck}`, true);
    const itself = mech.bodyOf[240];
    expect(mech.joints[kin.parentLink(itself)!.joint].motor).toBe(true);
    expect(kin.turnsLikeAKnob(itself)).toBe(false);
  });
});
