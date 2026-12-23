// Three gear pairs that stand a little off where a gear pair is usually built, and mesh:
// an 8 tooth gear beside a crown gear's own teeth, a gear on a tipped axle on its rack, and a
// gear 2 LDU further from its worm than their pitch radii.
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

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
});
