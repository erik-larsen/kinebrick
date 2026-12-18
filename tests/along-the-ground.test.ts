// alongTheGround (src/along-the-ground.ts): the move that keeps a model put back as loaded where it
// had got to on the ground (Erik's report on the 42039, 2026-12-12).
import { describe, expect, it } from 'vitest';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { alongTheGround } from '../src/along-the-ground.ts';

const near = (a: Matrix4, b: Matrix4, tol = 1e-9) => a.elements.every((x, k) => Math.abs(x - b.elements[k]) < tol);
const pose = (turn: number, at: [number, number, number], tip = 0) =>
  new Matrix4().compose(new Vector3(...at), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), turn).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), tip)), new Vector3(1, 1, 1));

describe('alongTheGround', () => {
  it('stands a model put back as loaded where it had rolled to, turned as it had turned', () => {
    const loaded = pose(0.2, [0, 7.3, 0.3]);
    const rolled = pose(0.9, [120, 7.3, -690]);
    const move = alongTheGround(rolled, loaded);
    expect(near(move.clone().multiply(loaded), rolled)).toBe(true);
  });

  it('neither lifts nor tips it: the loaded height and tip are kept', () => {
    const loaded = pose(0, [5, 7.3, 0], 0.05);
    const lifted = pose(1.3, [-300, -40, 250], 0.3);
    const placed = alongTheGround(lifted, loaded).multiply(loaded);
    expect(placed.elements[13]).toBeCloseTo(7.3, 9);
    expect(placed.elements[12]).toBeCloseTo(-300, 9);
    expect(placed.elements[14]).toBeCloseTo(250, 9);
    // The tip as loaded: the body's own y axis as far from upright as it was.
    const up = (m: Matrix4) => new Vector3().setFromMatrixColumn(m, 1).y;
    expect(up(placed)).toBeCloseTo(up(loaded), 9);
  });

  it('is no move where the model has not moved', () => {
    const at = pose(-2.1, [40, 3, 9]);
    expect(near(alongTheGround(at, at), new Matrix4())).toBe(true);
  });
});
