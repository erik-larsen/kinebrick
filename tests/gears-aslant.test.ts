import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

describe("a bevel gear on a shaft drawn a little off its arm", () => {
  // Read from the OMR file, which a checkout on GitHub does not have.
  const file = 'omr/42078-1 Mack Anthem.mpd';
  const skip = !existsSync(file) || !existsSync('ldraw/parts');
  it.skipIf(skip)("42078: meshes with the gear of each crane arm's actuator, in a bearing its pins hold stiffly", async () => {
    const { mech } = await loadModel(file, true);
    for (const [a, b] of [[1940, 1983], [2168, 2140]]) {
      expect(mech.meshes.some((m) => m.kind === 'bevel' && [mech.gears[m.gearA].part, mech.gears[m.gearB].part].sort().join() === [a, b].sort().join())).toBe(true);
    }
    for (const connector of [1939, 2167]) {
      const body = mech.bodyOf[connector];
      const pivots = mech.joints.filter((j) => (j.bodyA === body || j.bodyB === body) && j.stiff);
      expect(pivots.length).toBe(1);
    }
  }, 120000);
});
