// A bevel pair whose axes pass each other a little apart still meshes: the 42114's 12 tooth gears
// p806 and p837, on the cross shafts of its two tipping cylinders, pass 0.67 LDU beside the 20
// tooth gears p811 and p842.
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { closestPoints } from '../src/inference/gears.ts';

const MODEL = 'omr/42114-1 6x6 Volvo Articulated Hauler.mpd';

describe.skipIf(!existsSync(MODEL) || !existsSync('ldraw/parts'))('bevel gears on axes a little apart', () => {
  it('mesh in the 42114 where its tipping cylinders are driven', async () => {
    const { mech } = await loadModel(MODEL, true);
    for (const [a, b] of [[806, 811], [837, 842]]) {
      const mesh = mech.meshes.find((m) => [mech.gears[m.gearA].part, mech.gears[m.gearB].part].sort((x, y) => x - y).join() === `${a},${b}`);
      expect(mesh?.kind).toBe('bevel');
      const [ga, gb] = [mech.gears[mesh!.gearA], mech.gears[mesh!.gearB]];
      const { distance } = closestPoints(ga.center, ga.axis, gb.center, gb.axis);
      expect(distance).toBeGreaterThan(0.5);
      expect(distance).toBeLessThan(1);
    }
  }, 120_000);
});
