import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import { parseLdr } from '../src/ldr.ts';
import { inferMechanism, pinsToFree } from '../src/mechanism.ts';

const library = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));

describe('pins on demand: only friction pins are freed', () => {
  it("a gear on a motor's output: the output turns stiffly, but it is the motor's, not a pin to free (42109 fn 3)", () => {
    // A Power Functions Medium Motor, an axle in its output, and a gear on the axle.
    const parts = parseLdr('1 71 0 0 0 1 0 0 0 1 0 0 0 1 58120.dat\n1 7 0 0 -40 0 0 -1 0 1 0 1 0 0 3706.dat\n1 7 0 0 -80 1 0 0 0 1 0 0 0 1 3648.dat');
    const allFree = inferMechanism(parts, library, roles, [], new Set(), true);
    const output = allFree.joints.find((j) => j.motor);
    expect(output?.stiff).toBe(true);
    expect(pinsToFree(allFree, 2)).toEqual([]);
  });

  it('a part held still: no pin is freed for a motion that would move it (8273 fn 5)', () => {
    // Four beams in a parallelogram, a friction pin at each corner: part 0 the frame, 1 and 2 the
    // two arms on it, 3 across their ends. An arm turns only if the other does.
    const along = (y: number, x: number) => `1 0 ${x} ${y} 0 1 0 0 0 1 0 0 0 1 32525.dat`;
    const arm = (z: number) => `1 0 20 20 ${z} 0 0 1 0 1 0 -1 0 0 32523.dat`;
    const pin = (y: number, x: number, z: number) => `1 0 ${x} ${y} ${z} 0 -1 0 1 0 0 0 0 1 2780.dat`;
    const parts = parseLdr([along(0, 0), arm(-80), arm(80), along(40, 40), pin(10, 0, -80), pin(10, 0, 80), pin(30, 40, -80), pin(30, 40, 80)].join('\n'));
    const allFree = inferMechanism(parts, library, roles, [], new Set(), true);
    expect(pinsToFree(allFree, 1).sort()).toEqual([4, 5, 6, 7]);
    expect(pinsToFree(allFree, 1, [2])).toEqual([]);
  });
});

// The reading frees a bar in a clip by the clip's part (see pinOf in src/inference/pins.ts), so
// the search names that part: naming the bar's part frees nothing (the train layouts' coach doors,
// the 42033 Record Breaker's canopy, whose record listed the canopy itself as a freed pin).
describe('pins on demand: a stiff fit is named by the part that frees it', () => {
  // The 42033's canopy (its bar) in the clip that holds it, placed as in the model.
  const canopy = '1 40 20 -80.5534 19.4856 1 0 0 0 0.9993 -0.0349 0 0.0349 0.9993 92279.dat';
  const clip = '1 0 20 -54.1589 -20.141 0 1 0 0.9998 0 0.0175 0.0175 0 -0.9998 47994.dat';

  it('a bar in a clip: the clip, whichever of the two parts is pressed', () => {
    const parts = parseLdr(`${canopy}\n${clip}`);
    const allFree = inferMechanism(parts, library, roles, [], new Set(), true);
    const fit = allFree.connections.find((c) => c.clip);
    expect(fit && [fit.male, fit.female, fit.stiff]).toEqual([0, 1, true]);
    const pressed = allFree.bodyOf[0] === 0 ? 1 : 0; // the part that is not the frame
    expect(pinsToFree(allFree, pressed)).toEqual([1]);
  });

  it('a friction pin through two beams: the pin, as before', () => {
    // A beam, a short beam beside it and the friction pin through both, placed as in the 42048.
    const parts = parseLdr('1 7 0 -29 -140 0 0 -1 -1 0 0 0 1 0 40490.dat\n1 7 20 -29 -160 0 0 -1 1 0 0 0 -1 0 18654.dat\n1 7 20 -29 -150 0 0 -1 0 -1 0 -1 0 0 2780.dat');
    const allFree = inferMechanism(parts, library, roles, [], new Set(), true);
    expect(allFree.connections.some((c) => c.male === 2 && c.stiff)).toBe(true);
    const pressed = allFree.bodyOf[0] === 0 ? 1 : 0; // the beam that is not the frame
    expect(pinsToFree(allFree, pressed)).toEqual([2]);
  });
});
