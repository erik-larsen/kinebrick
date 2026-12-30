import { Box3, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { furthest, goAlone, screwWay } from '../src/glide.ts';

// A part put back in one frame is drawn on its way there (src/glide.ts).
describe('the way from one place to another', () => {
  const middle = (m: Matrix4) => new Vector3().setFromMatrixPosition(m);
  const turned = (centre: Vector3, axis: Vector3, angle: number, along: number, from: Matrix4) =>
    new Matrix4().makeTranslation(centre.clone().addScaledVector(axis, along)).multiply(new Matrix4().makeRotationAxis(axis, angle)).multiply(new Matrix4().makeTranslation(centre.clone().negate())).multiply(from);
  const same = (a: Matrix4, b: Matrix4) => a.elements.forEach((x, i) => expect(x).toBeCloseTo(b.elements[i], 6));

  it('goes round the axle a part turns on, never straight across', () => {
    const [centre, axis] = [new Vector3(10, 20, 30), new Vector3(1, 2, 2).normalize()];
    const from = new Matrix4().makeRotationX(0.4).setPosition(100, 0, 0);
    const to = turned(centre, axis, -2.5, 8, from);
    const way = screwWay(from, to);
    same(way(0), from);
    same(way(1), to);
    same(way(0.5), turned(centre, axis, -1.25, 4, from));
  });
  it('takes the short way round', () => {
    const from = new Matrix4().setPosition(50, 0, 0);
    const way = screwWay(from, turned(new Vector3(), new Vector3(0, 1, 0), 1.5 * Math.PI, 0, from));
    same(way(0.5), turned(new Vector3(), new Vector3(0, 1, 0), -0.25 * Math.PI, 0, from));
  });
  it('goes straight where nothing turns', () => {
    const [from, to] = [new Matrix4().setPosition(0, 0, 0), new Matrix4().setPosition(0, 20, 0)];
    expect(middle(screwWay(from, to)(0.25)).y).toBeCloseTo(5, 9);
    expect(furthest([from, from], [from, to], [new Box3(), new Box3()])).toBe(20);
  });
});

describe('how far a part goes', () => {
  const box = (x: number, y: number, z: number) => new Box3(new Vector3(-x, -y, -z), new Vector3(x, y, z));

  // A leg of the 8270, turned about its own origin: counted by that alone it went 0, and was drawn home at once.
  it('is counted at its far edge, where it turns about its own origin', () => {
    const from = new Matrix4().setPosition(100, 20, -30);
    const to = from.clone().multiply(new Matrix4().makeRotationY(Math.PI));
    expect(furthest([from], [to], [box(50, 10, 0)])).toBeCloseTo(100, 6);
    expect(furthest([from], [to], [new Box3()])).toBeCloseTo(0, 6); // a part with no shape: by its origin
    expect(furthest([from], [from], [box(50, 10, 0)])).toBe(0);
  });
});

describe('the parts drawn on a way of their own', () => {
  // A lock pin put back into its hole is of the body it holds from then on: drawn with that, it jumped.
  it('are those that do not go as the first part of their body does', () => {
    const at = (x: number, y = 0) => new Matrix4().setPosition(x, y, 0);
    const turn = new Matrix4().makeRotationZ(0.5);
    const loaded = [at(0), at(40), at(80), at(120)];
    expect(goAlone([at(0), at(40), at(80, 15), at(120)], loaded, [[0, 1, 2], [3]])).toEqual([2]);
    // Turned as one, none does.
    expect(goAlone(loaded.map((m) => turn.clone().multiply(m)), loaded, [[0, 1, 2], [3]])).toEqual([]);
  });
});
