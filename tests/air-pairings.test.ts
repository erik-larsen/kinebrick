import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { airPairingsByModel } from '../scripts/air-pairings.ts';

// The viewer's copy of the sets' pairings (decision 578) is the sets' own: npm run air-pairings.
describe('data/air-pairings.json', () => {
  it('holds each set\'s pairings by its model\'s name, as the sets have them', () => {
    expect(JSON.parse(readFileSync('data/air-pairings.json', 'utf-8'))).toEqual(airPairingsByModel());
  });
});
