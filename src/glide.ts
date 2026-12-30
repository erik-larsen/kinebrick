// A move the viewer makes at once, drawn on its way there: what a row of the Mechanisms card puts back
// before it starts, and its first steps, had been seen as a jump from one frame to the next (the
// look-only pass of 23 December 2026: the 42113's rotors, the 42063's front wheel, the 8820's rear arm,
// a red lever turned over). Drawing only: the mechanism stands at its end all along.

import { type Box3, Matrix4, Quaternion, Vector3 } from 'three';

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

// How far, at most, any part goes from one set of places to another, in LDU: by the corner of its box (`boxes`,
// by the part's own axes) that goes furthest. By its origin alone, a part turned about it went nowhere: the 8270's
// legs, put back from half a turn out, were drawn at home at once.
export function furthest(from: Matrix4[], to: Matrix4[], boxes: Box3[]): number {
  let far = 0;
  from.forEach((m, i) => {
    const by = to[i].elements.map((x, e) => x - m.elements[e]);
    if (by.every((x) => Math.abs(x) < 1e-9)) return;
    const { min, max } = boxes[i];
    const corners = boxes[i].isEmpty() ? [[0, 0, 0]] : [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => [x, y, z])));
    for (const [x, y, z] of corners) far = Math.max(far, Math.hypot(...[0, 1, 2].map((e) => by[e] * x + by[4 + e] * y + by[8 + e] * z + by[12 + e])));
  });
  return far;
}

// The parts that do not go from one set of places to the other with the first part of their body (`bodies`: each
// body's parts): a pin put back into its hole, which is of what it holds from then on, while that stood still.
export function goAlone(from: Matrix4[], to: Matrix4[], bodies: number[][]): number[] {
  return bodies.flatMap(([first, ...others]) => {
    if (!others.length) return [];
    const back = from[first].clone().multiply(to[first].clone().invert());
    return others.filter((i) => back.clone().multiply(to[i]).elements.some((x, e) => Math.abs(x - from[i].elements[e]) > (e < 12 ? 1e-3 : 0.05)));
  });
}
