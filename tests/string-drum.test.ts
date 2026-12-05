import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

// A string's drum at its first circle on a wheel, where the points before it lie on that wheel's
// body (decision 601; see findStrings): the 8258 Crane Truck's string starts with its end tied on
// the reel p3960 (a point and a circle of 1.5), and its turns round the reel come third. Read from
// the OMR file, which a checkout on GitHub does not have.
const FILE = 'omr/8258-1 Crane Truck.mpd';
describe.skipIf(!existsSync(FILE) || !existsSync('ldraw/parts/32012.dat'))("the 8258's string", () => {
  it('is wound on its reel, from the reel\'s own circle, with its hook hanging on it', async () => {
    const { mech } = await loadModel(FILE, true);
    expect(mech.strings.length).toBe(1);
    const s = mech.strings[0];
    expect(s.drum?.body).toBe(mech.bodyOf[3960]);
    expect(s.drum?.point).toBe(2);
    expect(s.start).toBeNull();
    expect(s.hook).not.toBeNull();
  }, 300_000);
});
