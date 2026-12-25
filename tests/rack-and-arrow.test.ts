import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

// Part data that neither library gives (data/corrections.ldr): the studs a 1 x 20 rack's underside
// holds, and the neck of an arrow's shaft its rubber tip is pushed over.
const bodyOf = async (set: string) => {
  const { model } = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8')).curated;
  return existsSync(model) ? (await loadModel(model, model.startsWith('omr/'))).mech : null;
};

describe('part data of our own', () => {
  it.skipIf(!existsSync('ldraw/parts/2428.dat'))("the 8854's boom section is built on its rack: neither is loose", async () => {
    const mech = (await bodyOf('8854-1'))!;
    expect([903, 897].filter((p) => mech.loose.includes(p))).toEqual([]);
    // 30 parts were loose before; the section's 25 and two more are held now.
    expect(mech.loose.length).toBeLessThan(5);
  }, 60_000);

  it.skipIf(!existsSync('omr'))("an arrow's rubber tip flies with its shaft (8245, 8257)", async () => {
    for (const [set, shaft, tip] of [['8245-1', 69, 71], ['8257-1', 67, 69], ['8257-1', 323, 325]] as const) {
      const mech = await bodyOf(set);
      if (mech) expect(mech.bodyOf[tip]).toBe(mech.bodyOf[shaft]);
    }
  }, 60_000);
});
