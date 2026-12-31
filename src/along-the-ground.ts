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

// How far a model may tip (radians) or rise (LDU) before it is read afresh as it stands on the floor.
const TIPPED = 1e-3;
const RISEN = 0.1;

// How a model in use is read afresh: `moved`, what stands it back where it is once read (see Kinematics.carry), and `stands`,
// where its frame is read, or null for as the frame sees it, as built. Settled onto its tyres again as it is read (see
// Kinematics.settleFooting), it is carried by how far its frame, now posed `frame`, has moved since it settled (by `settling`).
// But one on the floor whose frame has tipped or risen since, an arm swung on its springs, was settled by that tip once more, and
// stood on another floor: it is read tipped as it stands, and only its way along the floor taken back.
export function readFrom(frame: Matrix4, settling: Matrix4, onFloor: boolean): { moved: Matrix4; stands: Matrix4 | null } {
  const moved = frame.clone().multiply(settling.clone().invert());
  const up = new Vector3(0, 1, 0).transformDirection(moved);
  if (!onFloor || (up.angleTo(new Vector3(0, 1, 0)) < TIPPED && Math.abs(moved.elements[13]) < RISEN)) return { moved, stands: null };
  const along = alongTheGround(moved, new Matrix4());
  return { moved: along, stands: along.clone().invert().multiply(frame) };
}
