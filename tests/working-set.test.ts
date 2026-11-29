import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics, type Options } from '../src/kinematics.ts';

// A drag's working set where the frame moves (decision 393). The 9397 Logging Truck rolled by a rear
// wheel: its set's ring goes by the tree path between each row's bodies, so the set is a small part
// of the model, where by whole chains it was 424 of 451 columns; and the turn ends where the same
// turn in full ends, within the set's second-order closing. Its front wheel, which doesn't touch the
// ground, goes on a set of its own when the frame clause is left out (wsFrame 'none'), and ends where
// it ends in full.
describe('the working set where the frame moves', () => {
  const truck = 'omr/9397-1 Logging Truck.mpd';
  const turned = async (part: number, options: Partial<Options>) => {
    const loaded = await loadModel(truck, true);
    const kin = new Kinematics(loaded.mech, options);
    kin.scrub = loaded.kin.scrub;
    const body = loaded.mech.bodyOf[part];
    const joint = kin.parentLink(body)!.joint;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    Kinematics.wsShared.small = 0;
    const went = kin.turnJoint(joint, 0.35);
    return { went, small: Kinematics.wsShared.small, columns: kin.ws?.columns.size ?? 0, poses: kin.poses.flatMap((m) => [...m.elements]) };
  };
  const apart = (a: number[], b: number[]) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
  it.skipIf(!existsSync(truck))("the 9397's rear wheel, rolled", async () => {
    const set = await turned(1450, {});
    const full = await turned(1450, { workingSet: false });
    expect(set.went).toBeCloseTo(full.went, 12);
    expect(set.small).toBeGreaterThan(5);
    expect(set.columns).toBeLessThan(100);
    expect(apart(set.poses, full.poses)).toBeLessThan(1e-6);
  }, 300_000);
  it.skipIf(!existsSync(truck))("the 9397's front wheel, without the frame clause", async () => {
    const set = await turned(1448, { wsFrame: 'none' });
    const full = await turned(1448, { workingSet: false });
    expect(set.went).toBeCloseTo(full.went, 12);
    expect(set.small).toBeGreaterThan(5);
    expect(apart(set.poses, full.poses)).toBeLessThan(1e-9);
  }, 300_000);
});
