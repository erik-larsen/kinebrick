import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { actuatorPivots } from '../src/mechanism.ts';
import { readParts } from '../scripts/load-model.ts';
import { touchingOf } from './touching.ts';

// Friction pins on one axis line are one hinge: the rule for stuck actuators (and pinsToFree) holds
// them again, or leaves them free, together (see pinsFor in src/inference/friction.ts). The 8258
// Crane Truck's upper boom turns on two such pins, p2193 and p2203 (at x -139, y -851). Held one
// at a time, either let the actuator's slide go on through the other, so whichever came first was
// held, and which that was turned on unrelated parts: as read with its hidden lines p2203 was held,
// the part beside it was fused to the boom, and fn5's motor jammed; with any one hidden part left
// out it was p2193's turn, and fn5 worked. Read from the OMR file, which a checkout on GitHub does
// not have.
const model = 'omr/8258-1 Crane Truck.mpd';

describe.skipIf(!existsSync(model) || !existsSync('ldraw/parts'))('the 8258 upper boom pivot', () => {
  it('frees both pins on the pivot line, worked out as read', async () => {
    const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
    const { text, parts, table, paths } = readParts(model, true);
    const pins = actuatorPivots(parts, table, roles, paths, await touchingOf(model, text, parts));
    expect(pins).toContain(2193);
    expect(pins).toContain(2203);
  }, 120000);
});
