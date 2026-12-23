// Hinge fingers drawn up to 1.5 LDU off axis are one hinge (fingerConnect in src/inference/fits.ts).
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

const here = (file: string) => existsSync(file) && existsSync('ldraw/parts');
const forklift = 'omr/8835-1 Forklift.mpd';
// The fingers of two parts as one stiff hinge: every fit between them held (a finger hinge turns
// stiffly, held until freed), and on one line.
function oneHinge(mech: Awaited<ReturnType<typeof loadModel>>['mech'], a: number, b: number) {
  const fits = mech.connections.filter((c) => (c.male === a && c.female === b) || (c.male === b && c.female === a));
  expect(fits.length).toBeGreaterThan(0);
  expect(fits.every((c) => c.held)).toBe(true);
  const along = fits[0].to.clone().sub(fits[0].from).normalize();
  for (const c of fits) {
    const off = c.from.clone().sub(fits[0].from);
    expect(off.addScaledVector(along, -off.dot(along)).length()).toBeLessThan(1e-3);
  }
  expect(mech.bodyOf[a]).toBe(mech.bodyOf[b]);
}

describe('hinge fingers a hair off their axis', () => {
  it.skipIf(!here(forklift))("the 8835's cab posts hinge on the plates under them, 1.05 LDU off, and the cab's left brick is in the frame", async () => {
    const { mech } = await loadModel(forklift, true);
    // Each post's lower hinge plate (p223, p224, 4275b) on the hinge plate under it (p217, p218, 4276b).
    oneHinge(mech, 217, 223);
    oneHinge(mech, 218, 224);
    // The left brick p205 with its hinge plate p218 hung on the tilt crank's axle alone; the right twin p195 was in the frame.
    expect(mech.bodyOf[205]).toBe(0);
    expect(mech.bodyOf[195]).toBe(0);
    // The tilt crank (p206, p207, p208) still turns in it.
    expect(mech.bodyOf[207]).not.toBe(0);
    expect([Math.max(...mech.bodyOf) + 1, mech.joints.length]).toEqual([25, 26]);
  }, 120_000);

  // The 8054 and the 10001 are Kinebrick's own model files (models/), read with their own table.
  it("the 8054's two hinge pairs, 1.02 LDU off, are hinges too", async () => {
    const { mech } = await loadModel('models/8054-Universal Motor Set.mpd', false);
    oneHinge(mech, 64, 65);
    oneHinge(mech, 68, 69);
    expect([Math.max(...mech.bodyOf) + 1, mech.joints.length]).toEqual([9, 10]);
  }, 120_000);

  // Fingers up to 1 LDU off were joined before the rule (the fit's own reach): these four sets read as they did.
  it('the 10001, whose fingers are 0.75 LDU off, reads as before', async () => {
    const { mech } = await loadModel('models/10001-Metroliner.mpd', false);
    expect([Math.max(...mech.bodyOf) + 1, mech.joints.length]).toEqual([27, 25]); // (25 and 23 while one magnet holder of each of its two couplings was fixed)
  }, 120_000);

  it.skipIf(!existsSync('omr') || !existsSync('ldraw/parts'))('the 8837, the 8001 and the 851, whose fingers are 0.59 to 0.75 LDU off, read as before', async () => {
    for (const [file, bodies, joints] of [['omr/8837-1 Pneumatic Excavator.mpd', 36, 42], ['omr/8001-1 Battle Droid.mpd', 48, 57], ['omr/851-1 Tractor.mpd', 28, 34]] as const) {
      if (!existsSync(file)) continue;
      const { mech } = await loadModel(file, true);
      expect([file, Math.max(...mech.bodyOf) + 1, mech.joints.length]).toEqual([file, bodies, joints]);
    }
  }, 240_000);
});
