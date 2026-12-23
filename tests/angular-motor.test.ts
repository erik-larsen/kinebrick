import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import { parseLdr } from '../src/ldr.ts';
import { inferMechanism, motorOutput } from '../src/mechanism.ts';

const library = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));

// The large angular motor 69730, read as its case (part 0) and its drive hub (part 1), placed as
// the LDraw part places them, with a pin (2) in a hole of the hub's face, an axle (3) in the hub's
// middle on that side and another (4) on the far side.
describe('the large angular motor', () => {
  const model = [
    '1 16 0 0 0 1 0 0 0 1 0 0 0 1 u9367c02.dat',
    '1 72 0 -50 0 1 0 0 0 1 0 0 0 1 u9363p02.dat',
    '1 7 20 -50 0 0 -1 0 1 0 0 0 0 1 3673.dat',
    '1 0 0 -60 0 0 -1 0 1 0 0 0 0 1 32062.dat',
    '1 0 0 40 0 0 -1 0 1 0 0 0 0 1 32062.dat',
  ].join('\n');
  const mech = inferMechanism(parseLdr(model), library, roles, []);

  it('is read as its case and its hub, the hub turning in the case', () => {
    expect(roles['69730.dat']).toBe('pieces');
    expect(mech.bodyOf[1]).not.toBe(mech.bodyOf[0]);
    expect(motorOutput(mech, 0)).toBe(mech.bodyOf[1]);
  });

  it('carries a pin in its face and an axle in either side with the hub, not with the case', () => {
    for (const part of [2, 3, 4]) expect(mech.bodyOf[part]).toBe(mech.bodyOf[1]);
  });
});
