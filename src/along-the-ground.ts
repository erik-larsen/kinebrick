// Moving a model along the ground (see resetModel in main.ts).

import { Matrix4, Vector3 } from 'three';

// The move that stands a body posed `now` where it stands posed `was`, as a model is moved along the
// ground: across it and round the upright only, neither up nor down nor tipped (LDraw's y is up and
// down), so a model put back as loaded stands on the ground as loaded, where it had got to.
export function alongTheGround(was: Matrix4, now: Matrix4): Matrix4 {
  // The body's axis that lies flattest, the same one in each: its turn round the upright.
  const flat = (pose: Matrix4, axis: number) => new Vector3().setFromMatrixColumn(pose, axis).setY(0);
  const axis = [0, 1, 2].reduce((best, k) => (flat(now, k).length() > flat(now, best).length() ? k : best), 0);
  const [a, b] = [flat(now, axis), flat(was, axis)];
  const turn = new Matrix4().makeRotationY(Math.atan2(a.z, a.x) - Math.atan2(b.z, b.x));
  const from = new Vector3().setFromMatrixPosition(now).applyMatrix4(turn);
  const to = new Vector3().setFromMatrixPosition(was);
  return new Matrix4().makeTranslation(to.x - from.x, 0, to.z - from.z).multiply(turn);
}
