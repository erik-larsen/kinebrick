import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { toothedBushes } from '../src/inference/bushes.ts';
import type { WorldCylinder } from '../src/inference/shared.ts';

// Toothed toggle joints' pin holes (round, 20 LDU) on one pin along x, as the 8855 Prop Plane's
// gimbal has them: each hole's teeth are at the end it runs to.
const hole = (part: number, start: number, dir: number): WorldCylinder => ({
  part,
  gender: 'F',
  caps: 'none',
  start: new Vector3(start, 0, 0),
  dir: new Vector3(dir, 0, 0),
  secs: [{ shape: 'R', radius: 6, length: 20 }],
});
const roles = ['toothed toggle joint', 'toothed toggle joint', 'toothed toggle joint'];

describe('toothedBushes: two toothed toggle joints face to face', () => {
  it('locks two whose rings of teeth face each other, touching', () => {
    // Part 0's hole runs from x -20 to 0 (teeth at 0); part 1's from 20 back to 0 (teeth at 0).
    const out = toothedBushes(roles, [hole(0, -20, 1), hole(1, 20, -1)]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ male: 0, female: 1, kind: 'rigid' });
  });

  it('leaves two whose teeth face away (the smooth faces touch)', () => {
    // Part 0's teeth at x -20, part 1's at 20: their smooth ends meet at 0.
    expect(toothedBushes(roles, [hole(0, 0, -1), hole(1, 0, 1)])).toHaveLength(0);
  });

  it('leaves two whose teeth face each other but further apart than TOUCH', () => {
    expect(toothedBushes(roles, [hole(0, -20, 1), hole(1, 23, -1)])).toHaveLength(0);
  });

  it('leaves two lying the same way along the pin', () => {
    expect(toothedBushes(roles, [hole(0, -20, 1), hole(1, 0, 1)])).toHaveLength(0);
  });
});
