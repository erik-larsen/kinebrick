import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import { parseLdr } from '../src/ldr.ts';
import { inferMechanism } from '../src/mechanism.ts';

const library = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));

// A friction pin with a hole across its head (15100), pushed into the end of a beam: see fixPins
// in src/inference/pins.ts. The pin lies along x, its head's hole at x 0 along y.
describe('a friction pin with a hole across its head', () => {
  const beam = '1 0 20 0 10 0 1 0 -1 0 0 0 0 1 43857.dat';
  const headPin = '1 0 0 0 0 1 0 0 0 1 0 0 0 1 15100.dat';
  const axle = '1 0 0 0 0 0 -1 0 1 0 0 0 0 1 4519.dat';
  // The pin's fit in the beam (part 0).
  const fit = (mech: ReturnType<typeof inferMechanism>) => mech.connections.filter((c) => c.male === 1 && c.female === 0);

  it('is held in its one beam, not fast, where its head carries an axle: a drag can free it', () => {
    const mech = inferMechanism(parseLdr([beam, headPin, axle].join('\n')), library, roles, []);
    expect(fit(mech).map((c) => [c.kind, c.held])).toEqual([['rigid', true]]);
  });

  it('is fast in its one beam where its head carries nothing', () => {
    const mech = inferMechanism(parseLdr([beam, headPin].join('\n')), library, roles, []);
    expect(fit(mech).map((c) => [c.kind, c.held ?? false])).toEqual([['rigid', false]]);
  });
});
