// A loose part's box (Mechanism.looseBoxes) is the same in every reading of a model, before a
// collision test has pulled the parts' shapes in (shrink in src/collisions.ts) and after, so that the
// check's --skip can make a check's readings again (measureShapes in scripts/load-model.ts).
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel, readParts } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { keepReadings, sameReadings } from '../scripts/readings.ts';
import { Collisions, connectedPairs } from '../src/collisions.ts';

const FILE = 'models/8835-Forklift.mpd'; // four of its parts read as loose
const load = async () => {
  const { text, parts } = readParts(FILE, false);
  const shapes = await partShapes(FILE, text, parts);
  return { shapes, loaded: await loadModel(FILE, false, undefined, shapes) };
};

describe.skipIf(!existsSync('ldraw/parts') || !existsSync(FILE))("the 8835's loose parts", () => {
  it('have the same boxes in a reading after a collision test, and the readings come out the same made again', async () => {
    const { shapes, loaded } = await load();
    const log = keepReadings(loaded);
    const before = loaded.mech.looseBoxes!;
    expect(before.length).toBeGreaterThan(0);
    new Collisions(shapes.map((s) => s.shape), loaded.mech.bodyOf, connectedPairs(loaded.mech), loaded.parts.map((p) => p.matrix), true);
    const pin = loaded.parts.findIndex((_, i) => loaded.mech.roles[i] === 'friction pin');
    const after = loaded.read(loaded.parts, new Set([pin])).mech.looseBoxes!;
    for (const b of before) {
      const a = after.find((x) => x.part === b.part)!;
      expect(a.min.toArray()).toEqual(b.min.toArray());
      expect(a.max.toArray()).toEqual(b.max.toArray());
    }
    expect(sameReadings((await load()).loaded, log)).toEqual({ same: true });
  });
});
