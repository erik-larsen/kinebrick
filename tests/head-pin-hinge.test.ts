import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { pinsToFree } from '../src/inference/friction.ts';

// A part that hangs on friction pins with a hole across their heads (15100, 65487) swings on the
// line through the heads: the pins to free are those of that line, not none (see pastHeadPins in
// src/inference/friction.ts). Real sets, so only where omr/ has been downloaded.
const model = (set: string) => (existsSync('omr') ? readdirSync('omr').find((f) => f.startsWith(`${set}-1 `) && f.endsWith('.mpd')) : undefined);

describe('a part that hangs on pins with a hole across their heads', () => {
  for (const [set, what, part, pins] of [
    ['42109', 'bonnet, on two of them', 894, [749, 761]],
    ['42123', "door's beam, held to the door by a pin and by one of them", 896, [903]],
  ] as [string, string, number, number[]][]) {
    it.skipIf(!model(set))(`frees the pins of its hinge: the ${set}'s ${what}`, async () => {
      const loaded = await loadModel(`omr/${model(set)}`, true);
      expect(pinsToFree(loaded.allFree(loaded.parts), part)).toEqual(pins);
    }, 60000);
  }
});
