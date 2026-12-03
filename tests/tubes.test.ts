import { readFileSync } from 'node:fs';
import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import { findConnections } from '../src/inference/fits.ts';
import { worldCylinders } from '../src/inference/shared.ts';
import { withTubes } from '../src/inference/tubes.ts';

const library = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const tubes = (name: string) => withTubes(name, library.parts[name] ?? []).filter((c) => c.secs[0].tube);

// Tubes (decision 476): a tube point at the middle of each four anti-studs, as a pivot.
describe('tubes under plates, tiles and bricks', () => {
  it('gives a 2 x 4 plate and a 2 x 4 brick three tubes each, and a 1 x 6 brick none', () => {
    expect(tubes('3020.dat').length).toBe(3);
    expect(tubes('3001.dat').length).toBe(3);
    expect(tubes('3009.dat').length).toBe(0);
  });

  it('adds none where the part has a female point there already (the 2 x 2 plate\'s middle hole)', () => {
    expect(tubes('3022.dat').length).toBe(0);
  });

  it('reads a 1 x 1 plate on a 2 x 4 plate\'s tube as a stiff turning joint, as built and freed alike', () => {
    // A 1 x 1 plate (3024) under a 2 x 4 plate (3020), its stud in the tube between the
    // 3020's first four anti-studs (at x -20, z 0, 8 LDU below the 3020's top).
    const parts = [
      { name: '3020.dat', matrix: new Matrix4() },
      { name: '3024.dat', matrix: new Matrix4().makeTranslation(-20, 8, 0) },
    ] as any[];
    const cyls = worldCylinders(parts, library);
    for (const frictionRigid of [true, false]) {
      const fits = findConnections(cyls, frictionRigid, new Set()).filter((c) => [c.male, c.female].includes(1));
      expect(fits.map((c) => [c.kind, !!c.stiff, !!c.held])).toEqual([['revolute', true, false]]);
    }
  });
});
