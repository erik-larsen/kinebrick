import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { findWheel } from '../src/inference/loops.ts';
import type { PathPoint, PlacedPart } from '../src/ldr.ts';
import type { Joint } from '../src/mechanism.ts';

// A string's circle is on a wheel if the wheel's axis runs within the circle's own radius of its
// middle (decision 607; see findWheel's second pass): a rope wound on a drum lies round it, not on
// its axis. The 7817 Crane Wagon's rope goes round its winch's drum 0.9 LDU off the drum's axis.
const parts: PlacedPart[] = [
  { name: 'frame.dat', color: 0, matrix: new Matrix4().makeTranslation(0, 0, -20) },
  { name: 'drum.dat', color: 0, matrix: new Matrix4() },
];
const roles = ['structure', 'structure'];
const bodyOf = [0, 1];
const joints: Joint[] = [{ kind: 'revolute', bodyA: 0, bodyB: 1, from: new Vector3(0, 0, -10), to: new Vector3(0, 0, 10), stiff: false }];
const circle = (x: number, radius = 5): PathPoint => ({ circle: true, center: new Vector3(x, 0, 0), axis: new Vector3(0, 0, 1), radius, turn: 1 });
const wheel = (point: PathPoint, forString: boolean, drum = forString) => findWheel(point, 0, parts, roles, bodyOf, joints, undefined, undefined, forString, drum);

describe("a string's circle round a drum", () => {
  it('is on the drum when its middle lies within its radius of the drum\'s axis', () => {
    expect(wheel(circle(0.9), true)).toMatchObject({ body: 1, joint: 0, mount: 0 });
  });
  it("is not, for a chain or a string's pulley, or when the axis lies outside the circle", () => {
    expect(wheel(circle(0.9), false)).toBeNull();
    expect(wheel(circle(0.9), true, false)).toBeNull();
    expect(wheel(circle(6, 5), true)).toBeNull();
  });
  it('is on the drum as before within AXIS_TOLERANCE, string or chain', () => {
    expect(wheel(circle(0.3), true)).toMatchObject({ body: 1 });
    expect(wheel(circle(0.3), false)).toMatchObject({ body: 1 });
  });
});
