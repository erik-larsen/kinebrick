import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { furthest, screwWay } from '../src/glide.ts';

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
    expect(furthest([from, from], [from, to])).toBe(20);
  });
});
