import { readFileSync } from 'node:fs';
import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import { worldCylinders } from '../src/inference/shared.ts';
import { onFourStuds } from '../src/inference/studs.ts';
import type { PlacedPart } from '../src/ldr.ts';

const table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const placed = (name: string, matrix: Matrix4): PlacedPart => ({ name, color: 16, matrix }) as PlacedPart;
// A connector (3651) standing on its bush end between four studs of a plate with holes (3709b), its foot at
// y = 0, the plate's top `below` it and sloped by `degrees` along its length.
const held = (below: number, degrees: number) => {
  const connector = placed('3651.dat', new Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, -10, 0));
  const plate = placed('3709b.dat', new Matrix4().makeRotationZ((degrees * Math.PI) / 180).setPosition(0, below, 0));
  return onFourStuds(worldCylinders([connector, plate], table)).map((c) => [c.male, c.female]);
};

describe('a round foot between four studs', () => {
  it('is held by them', () => expect(held(0, 0)).toEqual([[1, 0]]));
  it('is held on a plate that slopes by half a degree, 0.6 LDU low at two of the studs (the 8868\'s horns)', () => expect(held(0.5, 0.5)).toEqual([[1, 0]]));
  it('is not held 1.5 LDU above the plate', () => expect(held(1.5, 0)).toEqual([]));
});
