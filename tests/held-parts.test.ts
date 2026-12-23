import { readFileSync } from 'node:fs';
import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import { startHeld } from '../src/first-steps.ts';
import { Kinematics } from '../src/kinematics.ts';
import type { PlacedPart } from '../src/ldr.ts';
import { inferMechanism } from '../src/mechanism.ts';

const table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
const placed = (name: string, x: number, y: number, z: number, rows = [1, 0, 0, 0, 1, 0, 0, 0, 1]): PlacedPart => ({ name, color: 16, matrix: new Matrix4().set(rows[0], rows[1], rows[2], x, rows[3], rows[4], rows[5], y, rows[6], rows[7], rows[8], z, 0, 0, 0, 1) });
const BEAM = [0, 0, 1, 0, 1, 0, -1, 0, 0];
const UPRIGHT = [0, -1, 0, 1, 0, 0, 0, 0, 1];

// A frame beam (15L, 32278), a second beam above it held to it by one friction pin (2780), and an axle
// (32073) that turns in both holes at the frame's other end, the part the row holds.
const [FRAME, ARM, PIN, HELD] = [0, 1, 2, 3];
const model = (): PlacedPart[] => [
  placed('32278.dat', 0, 0, 0, BEAM),
  placed('32524.dat', -80, -20, 0, BEAM),
  placed('2780.dat', -140, -10, 0, UPRIGHT),
  placed('32073.dat', 140, 0, 0, UPRIGHT),
];

// The viewer as far as a row's start needs it: freeing pins works the mechanism out afresh, with a
// new solver, as main.ts's freePins does.
const viewer = () => {
  const read = (freed: Set<number>) => {
    k.mech = inferMechanism(model(), table, roles, [], freed);
    k.kin = new Kinematics(k.mech);
  };
  const k: any = { freePins: (pins: number[]) => read(new Set(pins)) };
  read(new Set());
  return k;
};

describe("a row's held parts, where pins are freed before its motor starts", () => {
  it('are frozen when the motor starts, by part, and in the list of what the card froze', () => {
    const k = viewer();
    const before = k.mech.bodyOf[HELD];
    k.kin.toggleFreeze(before);
    const frozen = [HELD];
    expect(k.mech.bodyOf[ARM]).toBe(k.mech.bodyOf[FRAME]);
    k.freePins([PIN]);
    // The arm is a body of its own now, and nothing is frozen in the new solver.
    expect(k.mech.bodyOf[ARM]).not.toBe(k.mech.bodyOf[FRAME]);
    expect(k.kin.frozenBodies()).toEqual([]);
    const atStart = startHeld(k, [HELD], frozen, () => k.kin.frozenBodies());
    expect(atStart).toEqual([k.mech.bodyOf[HELD]]);
    expect(frozen).toEqual([HELD]);
  });
  it('stay as they are where nothing was read afresh, and a row that holds none freezes none', () => {
    const k = viewer();
    k.kin.toggleFreeze(k.mech.bodyOf[HELD]);
    expect(startHeld(k, [HELD], [HELD], () => k.kin.frozenBodies())).toEqual([k.mech.bodyOf[HELD]]);
    const other = viewer();
    expect(startHeld(other, [], [], () => other.kin.frozenBodies())).toEqual([]);
  });
});
