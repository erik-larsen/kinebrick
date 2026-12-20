import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readParts } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { touchingFrom } from '../src/collisions.ts';

// What parts touch as built, worked out ahead in slices (Touching.prepare): the same answers as in
// one go, and every slice gets further, however short. The page answers its pin helper so: in one go
// it froze for 1.4 s on this layout. Needs the library in ldraw/ and the model in omr/.
const record = 'data/trains/10128-1.json';
const model = existsSync(record) ? JSON.parse(readFileSync(record, 'utf-8')).curated.model : '';

describe('what parts touch, worked out in slices', () => {
  it.skipIf(!existsSync(model) || !existsSync('ldraw/parts'))('the 10128: the slices answer as one go does', async () => {
    const { text, parts } = readParts(model, true);
    const meshes = (await partShapes(model, text, parts)).map((s, i) => (parts[i]?.path ? [] : s.shape));
    const built = parts.map((p) => p.matrix);
    // Every third part asked about, so that pairs of two asked parts and of one are both in it.
    const asked = parts.map((_, i) => i).filter((i) => i % 3 === 0);
    const inOneGo = touchingFrom(meshes, built, true)(built, asked, true);
    const sliced = touchingFrom(meshes, built, true);
    let slices = 1;
    while (!sliced.prepare!(built, asked, 0)) if (++slices > 100_000) throw new Error('the slices get no further');
    expect(slices).toBeGreaterThan(100);
    // All known now: a slice with no time left has nothing to test.
    expect(sliced.prepare!(built, asked, 0)).toBe(true);
    expect([...sliced(built, asked, true)]).toEqual([...inOneGo]);
    expect([...inOneGo.values()].some((list) => list.length > 0)).toBe(true);
  }, 120_000);
});
