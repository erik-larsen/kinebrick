import { readFileSync } from 'node:fs';
import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import { startHeld } from '../src/first-steps.ts';
import { keepFrozen } from '../src/kept-over.ts';
import { Kinematics } from '../src/kinematics.ts';
import type { PlacedPart } from '../src/ldr.ts';
import { holdAgain, inferMechanism } from '../src/mechanism.ts';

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

// The viewer as far as a row's start needs it: freeing pins, or letting them hold again, works the
// mechanism out afresh, with a new solver that keeps what was frozen, as main.ts's freePins and
// holdPins do. `before`: whether the row played before had freed the pin.
const viewer = (before = false) => {
  const k: any = {};
  const read = (freed: number[], holding: number[] = []) => {
    const was = k.kin ? { mech: k.mech, kin: k.kin } : null;
    const free = inferMechanism(model(), table, roles, [], new Set([...freed, ...holding]));
    k.mech = holding.length ? holdAgain(free, new Set(holding)) : free;
    k.kin = new Kinematics(k.mech);
    if (was) keepFrozen(was, k);
  };
  k.freePins = (pins: number[]) => read(pins);
  k.holdPins = (pins: number[]) => read([], pins);
  read(before ? [PIN] : []);
  return k;
};
const bodyAt = (k: any, part: number) => k.kin.whole(k.mech.bodyOf[part]);

describe("a row's held parts, where pins are freed before its motor starts", () => {
  it('are frozen once when the motor starts, by part, and in the list of what the card froze', () => {
    const k = viewer();
    k.kin.toggleFreeze(k.mech.bodyOf[HELD]);
    const frozen = [HELD];
    expect(k.mech.bodyOf[ARM]).toBe(k.mech.bodyOf[FRAME]);
    k.freePins([PIN]);
    expect(k.mech.bodyOf[ARM]).not.toBe(k.mech.bodyOf[FRAME]);
    expect(startHeld(k, [HELD], frozen, () => k.kin.frozenBodies())).toEqual([k.mech.bodyOf[HELD]]);
    expect(frozen).toEqual([HELD]);
  });
  it('a part on a pin that held again and is freed once more is frozen, which the reading alone does not do', () => {
    const k = viewer(true);
    k.kin.toggleFreeze(k.mech.bodyOf[ARM]);
    k.holdPins([PIN]);
    k.freePins([PIN]);
    expect(k.kin.frozenBodies()).toEqual([]);
    expect(startHeld(k, [ARM], [], () => k.kin.frozenBodies())).toEqual([k.mech.bodyOf[ARM]]);
  });
  it('a part that a pin still holds fast to the frame is not frozen: it would hold the whole model', () => {
    const k = viewer(true);
    k.holdPins([PIN]);
    expect(k.mech.bodyOf[ARM]).not.toBe(k.mech.bodyOf[FRAME]);
    expect(bodyAt(k, ARM)).toBe(bodyAt(k, FRAME));
    const frozen: number[] = [];
    expect(startHeld(k, [ARM], frozen, () => k.kin.frozenBodies())).toEqual([]);
    expect(frozen).toEqual([]);
  });
  it('stay as they are where nothing was read afresh, and a row that holds none freezes none', () => {
    const k = viewer();
    k.kin.toggleFreeze(k.mech.bodyOf[HELD]);
    expect(startHeld(k, [HELD], [HELD], () => k.kin.frozenBodies())).toEqual([k.mech.bodyOf[HELD]]);
    const other = viewer();
    expect(startHeld(other, [], [], () => other.kin.frozenBodies())).toEqual([]);
  });
});
