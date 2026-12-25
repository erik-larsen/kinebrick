import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { headingOf } from '../src/constraints/strings.ts';

// A hook on a string turns about the upright as far as what it hangs from (see strings). That heading was read
// from where the body's x axis pointed, or its z axis within 6 degrees of upright, a quarter turn the wrong
// way: it went half round as the 8258 Crane Truck's upper boom came to 85 degrees, and stopped the boom at
// 53 LDU of the 60.5 its actuator has that way.
describe('how far a body has turned about the upright', () => {
  const near = (a: number, b: number) => expect(Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))).toBeLessThan(1e-9);
  it.each([0, 1, 3, -2])('is its turn there however far it is tilted: %f', (turn) => {
    for (const tilt of [0, 0.5, 1.46, 1.48, 1.6, 2.5, -1.48, -2.5])
      for (const level of [0, 0.7, Math.PI / 2, 2]) {
        // Tilted about a level axis, any one, and turned about the upright.
        const tilted = new Matrix4().makeRotationY(level).multiply(new Matrix4().makeRotationZ(tilt)).multiply(new Matrix4().makeRotationY(-level));
        near(headingOf(new Matrix4().makeRotationY(turn).multiply(tilted)), turn);
      }
  });
});
