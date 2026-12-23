// Three gear pairs that stand a little off where a gear pair is usually built, and mesh:
// an 8 tooth gear beside a crown gear's own teeth, a gear on a tipped axle on its rack, and a
// gear 2 LDU further from its worm than their pitch radii.
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

const PAIRS: [string, string, number, number][] = [
  ['omr/8464-1 Pneumatic Front End Loader.mpd', 'spur', 31, 157],
  ["omr/8840-1 Rally Shock n' Roll Racer.mpd", 'rack', 62, 144],
  ['omr/8856-1 Whirlwind Rescue.mpd', 'worm', 337, 245],
];

describe('gears that only just reach each other mesh', () => {
  for (const [model, kind, a, b] of PAIRS) {
    it.skipIf(!existsSync(model) || !existsSync('ldraw/parts'))(`${kind}: ${model.slice(4, -4)}`, async () => {
      const { mech } = await loadModel(model, true);
      const found = mech.meshes.filter((m) => mech.gears[m.gearA].part === a && mech.gears[m.gearB].part === b);
      expect(found.map((m) => m.kind)).toEqual([kind]);
    }, 120_000);
  }

  // The gear stands 32 LDU from its worm's axis, not 30: it still goes one tooth of its 16 for each turn.
  it.skipIf(!existsSync(PAIRS[2][0]) || !existsSync('ldraw/parts'))('the 8856: the gear off its worm turns 1/16 as fast', async () => {
    const { mech } = await loadModel(PAIRS[2][0], true);
    const kin = new Kinematics(mech);
    const worm = kin.parentLink(mech.bodyOf[337])!.joint;
    const gear = kin.parentLink(mech.bodyOf[245])!.joint;
    kin.reset();
    kin.turnJoint(worm, Math.PI / 2);
    expect(Math.abs(kin.jointAngles[gear])).toBeCloseTo(Math.PI / 32, 5);
  }, 120_000);
});
