import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel, readParts } from '../scripts/load-model.ts';
import { pinsToFree } from '../src/inference/friction.ts';
import { actuatorPivots } from '../src/mechanism.ts';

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

// The rule for stuck actuators looks for pins in the pieces near the actuator, and a pin with a hole
// across its head is one piece with the part it sits in (see Connection.seat): the 42113's landing
// gear actuator swings on p881, which goes through such a head.
it.skipIf(!model('42113'))('finds the pin an actuator swings on through such a head: the 42113\'s landing gear', async () => {
  const file = `omr/${model('42113')}`;
  const loaded = await loadModel(file, true);
  const roles = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
  expect(actuatorPivots(loaded.parts, loaded.table, roles, readParts(file, true).paths, loaded.touching)).toEqual([881]);
}, 60000);
