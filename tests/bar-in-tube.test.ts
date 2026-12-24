import { readFileSync } from 'node:fs';
import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import { findConnections } from '../src/inference/fits.ts';
import { worldCylinders } from '../src/inference/shared.ts';
import type { PlacedPart } from '../src/ldr.ts';

const table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
// A part placed as an LDraw line places it: position, then the orientation's rows.
const placed = (name: string, x: number, y: number, z: number, r = [1, 0, 0, 0, 1, 0, 0, 0, 1]): PlacedPart => ({ name, color: 16, matrix: new Matrix4().set(r[0], r[1], r[2], x, r[3], r[4], r[5], y, r[6], r[7], r[8], z, 0, 0, 0, 1) }) as PlacedPart;
const between = (parts: PlacedPart[], rigid = false) => findConnections(worldCylinders(parts, table), rigid, new Set()).filter((c) => c.male !== c.female);

describe('a bar in a tube closed at one end', () => {
  // A bar 3 long (87994) in the hollow of a friction pin with a towball (6628), as the 42083 has them.
  const inPin = [placed('87994.dat', 260, -73, 280, [0, 0, 1, 0, -1, 0, 1, 0, 0]), placed('6628.dat', 260, -73, 280, [0, 1, 0, -1, 0, 0, 0, 0, 1])];

  it('is held in it as a hinge is: rigid until freed, and stiff where it may turn', () => {
    expect(between(inPin, true)).toMatchObject([{ male: 0, female: 1, kind: 'rigid', held: true }]);
    expect(between(inPin)).toMatchObject([{ male: 0, female: 1, kind: 'revolute', stiff: true }]);
  });

  it("isn't joined to a Technic brick by the hollow of its stud, 4 LDU deep, where it only stands", () => {
    // The bar's lower end 4 LDU down in the stud of a brick 1 x 2 (3700), the brick's top at y = 0.
    const bar = worldCylinders([placed('87994.dat', 0, 0, 0)], table)[0];
    const long = bar.secs.reduce((sum, s) => sum + s.length, 0);
    const lowest = Math.max(bar.start.y, bar.start.y + bar.dir.y * long);
    expect(between([placed('87994.dat', 10, -lowest, 0), placed('3700.dat', 0, 0, 0)])).toEqual([]);
  });
});
