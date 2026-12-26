// A move the viewer makes at once, drawn on its way there: what a row of the Mechanisms card puts back
// before it starts, and its first steps, had been seen as a jump from one frame to the next (the
// look-only pass of 23 December 2026: the 42113's rotors, the 42063's front wheel, the 8820's rear arm,
// a red lever turned over). Drawing only: the mechanism stands at its end all along.

import { Matrix4, Quaternion, Vector3 } from 'three';

// The way from one place to another as one turn about a line and a slide along it, as a part on an
// axle or a hinge goes: at `t` 0 the first place, at 1 the second. Straight on where it turns too
// little to have such a line.
export function screwWay(from: Matrix4, to: Matrix4): (t: number) => Matrix4 {
  const by = to.clone().multiply(from.clone().invert());
  const turn = new Quaternion().setFromRotationMatrix(by).normalize();
  if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w); // the short way round
  const move = new Vector3().setFromMatrixPosition(by);
  const axis = new Vector3(turn.x, turn.y, turn.z);
  const half = Math.atan2(axis.length(), turn.w);
  if (half < 1e-3) {
    const [a, b] = [new Quaternion().setFromRotationMatrix(from), new Quaternion().setFromRotationMatrix(to)];
    const [p, q] = [new Vector3().setFromMatrixPosition(from), new Vector3().setFromMatrixPosition(to)];
    return (t) => new Matrix4().compose(p.clone().lerp(q, t), a.clone().slerp(b, t), new Vector3(1, 1, 1));
  }
  axis.normalize();
  const along = move.dot(axis);
  const across = move.clone().addScaledVector(axis, -along);
  const centre = across.clone().add(axis.clone().cross(across).multiplyScalar(1 / Math.tan(half))).multiplyScalar(0.5);
  return (t) => {
    const place = new Matrix4().makeTranslation(centre.clone().addScaledVector(axis, along * t));
    place.multiply(new Matrix4().makeRotationAxis(axis, 2 * half * t)).multiply(new Matrix4().makeTranslation(centre.clone().negate()));
    return place.multiply(from);
  };
}

// How far, at most, any part goes from one set of places to another, by its middle, in LDU.
export const furthest = (from: Matrix4[], to: Matrix4[]) =>
  from.reduce((far, m, i) => Math.max(far, new Vector3().setFromMatrixPosition(m).distanceTo(new Vector3().setFromMatrixPosition(to[i]))), 0);
