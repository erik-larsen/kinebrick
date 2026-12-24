// The 42131's two blade lift actuators lean 1.49 degrees in their housings, by the play between
// them. Each one's input still turns, on the line its axle has in the housing, and screws the rod out.
import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

const MODEL = 'omr/42131-1 Cat D11 Bulldozer.mpd';

it.skipIf(!existsSync(MODEL) || !existsSync('ldraw/parts'))("the 42131's blade lift actuators turn on their inputs", async () => {
  const { mech, parts } = await loadModel(MODEL, true);
  for (const [input, barrel, housing] of [[4120, 4121, 4123], [4195, 4196, 4198]]) {
    expect([parts[input].name, parts[housing].name]).toEqual(['47157.dat', '61904.dat']);
    expect(mech.bodyOf[barrel]).toBe(mech.bodyOf[housing]);
    expect(mech.bodyOf[input]).not.toBe(mech.bodyOf[barrel]);
  }
}, 120_000);
