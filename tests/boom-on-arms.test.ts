import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

// A boom hinged at its end that lies on beams turning under it (see restingParts).
describe('a boom that lies on its lifting arms', () => {
  const crane = 'omr/8270-1 Rough Terrain Crane.mpd';
  it.skipIf(!existsSync(crane))("rises with the 8270's arms as the knob turns, and comes back down with them", async () => {
    const { mech, kin } = await loadModel(crane, true);
    const [knob, arms, boom] = [39, 25, 30].map((p) => mech.bodyOf[p]);
    expect(mech.rests!.map((r) => [r.body, ...new Set(r.on.map((o) => o.body))])).toEqual([[boom, arms]]);
    const pitch = (b: number) => Math.abs(Math.atan2(kin.poses[b].elements[9], kin.poses[b].elements[10]));
    const joint = kin.parentLink(knob)!.joint;
    // The knob's worm turns the arms' 8 tooth gear an eighth as fast, up for one way of turning.
    for (let k = 0; k < 8; k++) kin.turnJoint(joint, 0.5);
    expect(pitch(arms)).toBeCloseTo(0.5, 3);
    expect(pitch(boom)).toBeGreaterThan(0.2);
    for (let k = 0; k < 8; k++) kin.turnJoint(joint, -0.5);
    expect(pitch(arms)).toBeCloseTo(0, 3);
    expect(pitch(boom)).toBeCloseTo(0, 2);
  });

  const crawler = 'omr/9391-1 Crawler Crane (Tracked Crane).mpd';
  it.skipIf(!existsSync(crawler))("isn't read where links are pinned to the boom, as the 9391's are", async () => {
    const { mech } = await loadModel(crawler, true);
    expect(mech.rests ?? []).toHaveLength(0);
  });
});
