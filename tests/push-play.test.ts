import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// A push tests its joint as a drag does, with play as the last resort (see turnsOnPlay in
// scripts/check-functions.ts and the stuck-hinge path in src/interaction.ts): a pushed control whose
// joint has no exact motion, no pins to free and no aim joint is turned on its joint as a drag turns
// it. The 8855 Prop Plane's control stick sits on a gimbal whose loop is a few thousandths of an LDU
// a radian off: pushed, it stopped at once with "no motion"; turned on play, it goes a step each way
// before its dead point, as a drag of it does in the viewer.
describe('a push with play last', () => {
  const plane = 'models/8855-Prop Plane.mpd';
  it.skipIf(!existsSync(plane) || !existsSync('ldraw/parts'))("turns the 8855's control stick on its joint, where a push found no motion", () => {
    const r = spawnSync(process.execPath, ['--max-old-space-size=4000', '--import', 'tsx', 'scripts/check-functions.ts', '--one', 'data/sets/8855-1.json', '--only', '1'], { encoding: 'utf-8', maxBuffer: 1e8 });
    expect(r.status).toBe(0);
    const fn = JSON.parse(r.stdout).functions[1];
    expect(fn.pushed?.[0]).not.toBe(true);
    expect(fn.turned[0][0]).toBeGreaterThan(0.01);
    expect(fn.turned[0][1]).toBeLessThan(-0.01);
  }, 120_000);
});
