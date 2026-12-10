// A click rotation hinge's pin (the 41680's friction pin) turns stiffly in its socket (ringPins in
// src/inference/fits.ts): the 8012's hips hold at rest, ring and pin both, and each frees on its own.
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

const droid = 'omr/8012-1 Super Battle Droid.mpd';

describe('click rotation pin', () => {
  it.skipIf(!existsSync(droid) || !existsSync('ldraw/parts'))("the 8012's right hip: the 41680's pin in the thigh's 41681 and its ring in the 41679s are held, not free", async () => {
    const { mech } = await loadModel(droid, true);
    const fit = (male: number, female: number) => mech.connections.find((c) => c.male === male && c.female === female)!;
    // p2387 41680 (the hinge), p2378 41681 (the thigh), p2386 and p2388 41679 (the ring's halves on the frame).
    for (const [male, female] of [[2387, 2378], [2386, 2387], [2388, 2387]]) expect(fit(male, female)).toMatchObject({ kind: 'rigid', held: true });
    // At rest the thigh, the hinge and the frame are one body: no free twist on the pin.
    expect(new Set([2378, 2387, 2386, 2388].map((p) => mech.bodyOf[p])).size).toBe(1);
  }, 120_000);
});
