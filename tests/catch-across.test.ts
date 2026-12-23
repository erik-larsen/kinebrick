import { readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import type { PlacedPart } from '../src/ldr.ts';
import { inferMechanism } from '../src/mechanism.ts';

const table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
const placed = (name: string, x: number, y: number, z: number, rows = [1, 0, 0, 0, 1, 0, 0, 0, 1]): PlacedPart => ({ name, color: 16, matrix: new Matrix4().set(rows[0], rows[1], rows[2], x, rows[3], rows[4], rows[5], y, rows[6], rows[7], rows[8], z, 0, 0, 0, 1) });

// A changeover catch (6641) at the middle, on an axle 8 (3707) along x through the axle hole in its
// middle (at z -20), fast in a beam at one end of the axle; and driving rings where its fork reaches
// (60 LDU from its middle), at the x given.
const [CATCH, AXLE, BEAM] = [0, 1, 2];
const model = (rings: number[]): PlacedPart[] => [
  placed('6641.dat', 0, 0, 0),
  placed('3707.dat', 0, 0, -20),
  // A beam 2 with an axle hole (60483), its hole (its y) along x.
  placed('60483.dat', -70, 0, -20, [0, 1, 0, -1, 0, 0, 0, 0, 1]),
  ...rings.map((x) => placed('18947.dat', x, 0, -60)),
];
const read = (parts: PlacedPart[], slid: number[] = []) => inferMechanism(parts, table, roles, [], new Set(), false, null, new Set(slid));

describe("a changeover catch slid along the axle it turns on (slidesAsked's catchAcross)", () => {
  it('slides, turning with the axle, as far as the axle and what is on it let it', () => {
    const mech = read(model([0, 40]), [CATCH]);
    expect(mech.slid).toEqual([CATCH]);
    const slides = mech.joints.filter((j) => j.asked);
    expect(slides).toHaveLength(1);
    expect(slides[0].kind).toBe('slide');
    expect(slides[0].turns).toBeFalsy();
    expect(new Set([slides[0].bodyA, slides[0].bodyB])).toEqual(new Set([mech.bodyOf[CATCH], mech.bodyOf[AXLE]]));
  });
  it('does not where no other ring stands within its way', () => {
    expect(read(model([0]), [CATCH]).slid).toEqual([]);
    expect(read(model([0, 120]), [CATCH]).slid).toEqual([]);
    // The other ring past the beam on the axle.
    expect(read(model([0, -80]), [CATCH]).slid).toEqual([]);
  });
  it('changes nothing where it is not asked', () => {
    const mech = read(model([0, 40]));
    expect(mech.bodyOf[CATCH]).toBe(mech.bodyOf[AXLE]);
    expect(mech.bodyOf[BEAM]).toBe(mech.bodyOf[AXLE]);
  });
});
