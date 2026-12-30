import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// A snowmobile stands on its one track and its two skis, where it is drawn on both (see src/inference/skis.ts).
const FILES = { 8272: 'omr/8272-1 Snowmobile.mpd', 42021: 'omr/42021-1 Snowmobile.mpd' };
const ready = (file: string) => existsSync('ldraw/parts') && existsSync(file);

describe('the skis of a model on one track', () => {
  it.skipIf(!ready(FILES[8272]))('the 8272 stands on its track and its two skis, and rolls on them', async () => {
    const { mech, kin } = await loadModel(FILES[8272], true);
    expect(mech.skis!.map((s) => mech.bodyOf[s.part])).toEqual([mech.bodyOf[615], mech.bodyOf[626]]);
    expect(kin.slidersDown.length).toBe(2);
    expect(kin.contactTreads.length).toBe(4);
    // Its track's wheel turned: the model goes, straight, and its skis keep their height.
    const before = kin.slidersDown.map((s) => kin.sliderPoint(s).clone());
    const wheel = mech.treads[kin.contactTreads[0]].body;
    const { joint } = kin.parentLink(wheel)!;
    kin.turnJoint(joint, 0.5, () => true);
    const went = kin.slidersDown.map((s, i) => kin.sliderPoint(s).clone().sub(before[i]));
    for (const w of went) {
      expect(w.length()).toBeGreaterThan(5);
      expect(Math.abs(w.y)).toBeLessThan(1e-3);
    }
    expect(went[0].distanceTo(went[1])).toBeLessThan(0.01);
  }, 60_000);

  it.skipIf(!ready(FILES[42021]))('the 42021, drawn with its track in the air, is kept still as before', async () => {
    const { mech, kin } = await loadModel(FILES[42021], true);
    expect(mech.skis ?? []).toEqual([]);
    expect(kin.contactTreads).toEqual([]);
  }, 60_000);

  it.skipIf(!ready(FILES[8272]))('with its skis 10 LDU off the floor it is kept still', async () => {
    const { mech } = await loadModel(FILES[8272], true);
    const kin = new Kinematics({ ...mech, skis: mech.skis!.map((s) => ({ ...s, radius: s.radius - 10 })) });
    expect(kin.contactTreads).toEqual([]);
    expect(kin.slidersDown).toEqual([]);
  }, 60_000);
});
