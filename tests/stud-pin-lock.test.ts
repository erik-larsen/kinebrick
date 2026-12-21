import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import { parseLdr } from '../src/ldr.ts';
import { inferMechanism } from '../src/mechanism.ts';

const library = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));

// Which part a pin is locked to (see fixPins in src/inference/pins.ts): for a pin with a stud end,
// one that is fixed to the part on its stud.
describe('the part a pin is locked to', () => {
  // The 8209 Future F1's rear pivot, placed as in the model: a rear side beam (part 0), the half
  // pin it swings on (1), a frame of the cockpit (2), the plate on the pin's stud end (3), and
  // the axle that holds the plate to the cockpit's frame (4).
  const rearBeam = '1 0 -25 0 -40 0 1 0 -1 0 0 0 0 1 32017.dat';
  const halfPin = '1 71 -30 0 -80 -1 0 0 0 -1 0 0 0 1 4274.dat';
  const cockpitFrame = '1 4 -15 0 -100 0 1 0 -1 0 0 0 0 1 32056.dat';
  const plate = '1 4 -38 0 -100 0 1 0 0 0 1 1 0 0 32124.dat';
  const axle = '1 0 0 0 -100 1 0 0 0 1 0 0 0 1 3705.dat';
  // The half pin's fits in a part, by kind.
  const fits = (mech: ReturnType<typeof inferMechanism>, part: number) => mech.connections.filter((c) => c.male === 1 && c.female === part).map((c) => c.kind);

  it('a half pin with a plate on its stud end is locked to the part the plate is fixed to, and the other part turns on it', () => {
    const mech = inferMechanism(parseLdr([rearBeam, halfPin, cockpitFrame, plate, axle].join('\n')), library, roles, []);
    expect(fits(mech, 3)).toEqual(['stud']);
    expect(fits(mech, 2)).toEqual(['rigid']);
    expect(fits(mech, 0)).toEqual(['revolute']);
    // The rear beam is a body of its own; the pin, the frame, the plate and the axle are one.
    expect(mech.bodyOf[0]).not.toBe(mech.bodyOf[2]);
    expect(new Set([1, 2, 3, 4].map((p) => mech.bodyOf[p])).size).toBe(1);
  });

  it('where the plate is fixed to neither part, the pin is locked as a plain pin is', () => {
    // Without the axle the plate sits on the stud end alone.
    const mech = inferMechanism(parseLdr([rearBeam, halfPin, cockpitFrame, plate].join('\n')), library, roles, []);
    expect(fits(mech, 0)).toEqual(['rigid']);
    expect(fits(mech, 2)).toEqual(['revolute']);
  });

  it("a plain pin's lock is as before: the part it goes furthest into", () => {
    // A beam, a short beam beside it and a pin through both, placed as in the 42048.
    const mech = inferMechanism(parseLdr('1 7 0 -29 -140 0 0 -1 -1 0 0 0 1 0 40490.dat\n1 7 20 -29 -160 0 0 -1 1 0 0 0 -1 0 18654.dat\n1 7 20 -29 -150 0 0 -1 0 -1 0 -1 0 0 3673.dat'), library, roles, []);
    const of = (part: number) => mech.connections.filter((c) => c.male === 2 && c.female === part).map((c) => c.kind);
    expect(of(0)).toEqual(['rigid']);
    expect(of(1)).toEqual(['revolute']);
  });
});
