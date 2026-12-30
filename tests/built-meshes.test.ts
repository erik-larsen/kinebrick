// The meshes a model has as built, in a model in use: they last while the teeth are in each other, by a wider measure
// than meshes are looked for in a file (see findMeshes' `built`), and nothing else is found by it.
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { findMeshes, meshNames } from '../src/inference/gears.ts';
import type { Gear } from '../src/mechanism.ts';

const spur = (part: number, x: number, aslant = 0): Gear => ({ part, body: part + 1, center: new Vector3(x, 0, 0), axis: new Vector3(0, Math.cos(aslant), Math.sin(aslant)), radius: 10, width: 20, teeth: 8, spur: true, bevel: '', apex: 0, crown: 0, worm: 0, face: null, length: 0 });
// A rack along x under a gear at the origin, its middle `along` from it, swung `aslant` out of the gear's plane.
const rack = (part: number, along: number, aslant = 0): Gear => ({ ...spur(part, along), center: new Vector3(along * Math.cos(aslant), along * Math.sin(aslant), 10), axis: new Vector3(Math.cos(aslant), Math.sin(aslant), 0), radius: 0, teeth: 10, spur: false, face: new Vector3(0, 0, -1), length: (10 * 2 * Math.PI * 10) / 8 });
const degrees = (d: number) => (d * Math.PI) / 180;

describe('two gears that mesh as built', () => {
  const built = [spur(0, 0), spur(1, 20)];
  const names = meshNames(built, findMeshes(built));
  it('mesh until their teeth are out of each other', () => {
    expect([...names]).toEqual(['0.0 1.0 spur']);
    for (const [apart, meshes] of [[22.15, true], [24.9, true], [25.2, false]] as const) {
      expect(findMeshes([spur(0, 0), spur(1, apart)])).toEqual([]);
      expect(findMeshes([spur(0, 0), spur(1, apart)], names).length).toBe(meshes ? 1 : 0);
    }
    expect(findMeshes([spur(0, 0), spur(1, 20, degrees(3))], names).length).toBe(1);
    expect(findMeshes([spur(0, 0), spur(1, 20, degrees(8))], names).length).toBe(0);
  });
  it('but no other two do so, nor two that have come onto one body', () => {
    expect(findMeshes([spur(0, 0), spur(1, 60), spur(2, 22.15)], names)).toEqual([]);
    expect(findMeshes([{ ...spur(0, 0), body: 2 }, { ...spur(1, 22.15), body: 2 }], names)).toEqual([]);
  });
});

describe('a gear and a rack that mesh as built', () => {
  const built = [spur(0, 0), rack(1, 0)];
  const names = meshNames(built, findMeshes(built));
  const half = built[1].length / 2;
  it('mesh as the rack swings a few degrees, and half a tooth past its last one', () => {
    expect([...names]).toEqual(['0.0 1.0 rack']);
    expect(findMeshes([spur(0, 0), rack(1, 0, degrees(2.3))])).toEqual([]);
    expect(findMeshes([spur(0, 0), rack(1, 0, degrees(2.3))], names).length).toBe(1);
    expect(findMeshes([spur(0, 0), rack(1, 0, degrees(8))], names).length).toBe(0);
    expect(findMeshes([spur(0, 0), rack(1, half + 0.31)])).toEqual([]);
    expect(findMeshes([spur(0, 0), rack(1, half + 0.31)], names).length).toBe(1);
    expect(findMeshes([spur(0, 0), rack(1, half + 7.5)], names).length).toBe(0);
  });
});

// Two racks end to end on one body: the gear on the first is on the second's row too, and stays so as they swing.
describe('a gear on a row of two racks as built', () => {
  const long = rack(1, 0).length;
  const row = (along: number, aslant = 0) => [spur(0, 0), rack(1, along, aslant), { ...rack(2, along + long, aslant), body: 2 }];
  const names = meshNames(row(0), findMeshes(row(0)));
  it('keeps the whole row as the racks swing a few degrees', () => {
    expect([...names].sort()).toEqual(['0.0 1.0 rack', '0.0 2.0 rack']);
    expect(findMeshes(row(0, degrees(2.3)))).toEqual([]);
    expect(findMeshes(row(0, degrees(2.3)), names).map((m) => m.gearB).sort()).toEqual([1, 2]);
    // At the row's far end, on the second rack.
    expect(findMeshes(row(-long, degrees(2.3)), names).map((m) => m.gearB).sort()).toEqual([1, 2]);
  });
  it('leaves it whole, past its last tooth', () => {
    expect(findMeshes(row(long / 2 + 7.5), names)).toEqual([]);
  });
});
