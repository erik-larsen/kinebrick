import { readFileSync } from 'node:fs';
import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import { findConnections } from '../src/inference/fits.ts';
import { worldCylinders } from '../src/inference/shared.ts';
import type { PlacedPart } from '../src/ldr.ts';

const table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const placed = (name: string, x: number, y: number, z: number): PlacedPart => ({ name, color: 16, matrix: new Matrix4().setPosition(x, y, z) }) as PlacedPart;
const between = (parts: PlacedPart[]) => findConnections(worldCylinders(parts, table), false, new Set()).filter((c) => c.male !== c.female);

describe('a plate 2 x 3 with a hole (3176)', () => {
  it('holds on two jumper plates side by side, half a stud off its grid (the 10194, pages 5 and 6)', () => {
    // Two jumpers (3794a, a stud in the middle of each), their long sides along z here, their studs at -10 and 10.
    const jumper = (x: number) => ({ ...placed('3794a.dat', x, 8, 0), matrix: new Matrix4().makeRotationY(Math.PI / 2).setPosition(x, 8, 0) }) as PlacedPart;
    const joins = between([placed('3176.dat', 0, 0, 0), jumper(-10), jumper(10)]);
    expect(joins.filter((c) => c.kind === 'stud')).toHaveLength(2);
  });

  it('still sits on a plate by four studs, no more', () => {
    const joins = between([placed('3176.dat', 0, 0, 0), placed('3022.dat', 0, 8, 0)]);
    const places = new Set(joins.filter((c) => c.kind === 'stud').map((c) => c.from.toArray().map((v) => v.toFixed(1)).join(' ')));
    expect(places.size).toBeLessThanOrEqual(4);
  });
});
