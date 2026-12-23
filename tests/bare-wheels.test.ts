import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import { parseLdr } from '../src/ldr.ts';
import { inferMechanism } from '../src/mechanism.ts';

const library = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));

const treadsOf = (part: string) => inferMechanism(parseLdr(`1 16 0 0 0 1 0 0 0 1 0 0 0 1 ${part}`), library, roles).treads.map((t) => ({ part: t.part, radius: t.radius }));

// What tells a wheel from a round part: its tread in the connection table (a W section), which
// tyres and one-piece wheels have (data/corrections.ldr for those the shadow library leaves out),
// and gears, pulleys and flywheels never do. A model on a gear has no ground, however round it is.
describe('one-piece wheels roll on the ground; round parts that are not wheels do not', () => {
  it.each([
    ['64711.dat', 77], // Wheel 20 x 64 with Spikes (the 42071's compactor wheels)
    ['32193.dat', 26], // Wheel 14 x 21 Solid Rubber (the 8209)
    ['4288.dat', 25], // Wheel 13 x 20 Solid Rubber (the 8217)
    ['2815.dat', 38], // Technic Wedge Belt Wheel Tyre, in the groove of a 4185 (the 42120's hidden wheels, the 8202's)
  ])('%s is a tread of radius %d', (part, radius) => {
    expect(treadsOf(part)).toEqual([{ part: 0, radius }]);
  });

  it.each([
    ['3649.dat'], // Technic Gear 40 Tooth
    ['4185.dat'], // Technic Wedge Belt Wheel: a pulley without its tyre
    ['3482.dat'], // Wheel Rim 8 x 17.5: a tyre's seat, not a tread
  ])('%s is no tread', (part) => {
    expect(treadsOf(part)).toEqual([]);
  });
});
