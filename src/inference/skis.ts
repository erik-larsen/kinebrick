// The skis of a model that stands on one track: a snowmobile's.

import { type Matrix4, Vector3 } from 'three';
import type { PartMesh } from '../collisions.ts';
import type { Mechanism } from '../mechanism.ts';
import type { Slider } from './sliders.ts';
import { GROUND_TOLERANCE } from './treads.ts';

// Where a tyre or a track's wheel touches a level floor: straight below its middle, across its axle (null: the
// axle is upright).
function lowestPoint(center: Vector3, axis: Vector3, radius: number): Vector3 | null {
  const down = new Vector3(0, 1, 0).addScaledVector(axis, -axis.y); // LDraw's y points down
  return down.length() < 1e-6 ? null : center.clone().addScaledVector(down.normalize(), radius);
}

// Where the model's treads touch the floor, if all that do are of one track; else null.
export function onOneTrack(mech: Pick<Mechanism, 'treads'>): Vector3[] | null {
  const at = mech.treads.map((t) => lowestPoint(t.center, t.axis, t.radius));
  const floor = Math.max(...at.map((p) => p?.y ?? -Infinity));
  const on = at.flatMap((p, i) => (p && floor - p.y < GROUND_TOLERANCE ? [i] : []));
  const track = on.length ? mech.treads[on[0]].track : undefined;
  if (track === undefined || !on.every((i) => mech.treads[i].track === track)) return null;
  return on.map((i) => at[i]!);
}

// The skis: the bodies with no tread that reach the floor beside the track, each on a level pin that it rocks on. A
// ski touches the floor at one point, straight below that pin's middle, and slides there: it is a slider (see
// sliders.ts) whose radius is the pin's height. At its two ends instead, it could not rock. Only where track and
// skis are a whole footing as the model is drawn (three points or more, not on one line): the 8272's stand 0.46 LDU
// lower than its track, but the 42021's 12 lower, its track in the air, and that model is kept still as before
// (decision 422). `shapes`: each part's shape, in its own coordinates.
export function findSkis(mech: Mechanism, parts: { matrix: Matrix4 }[], shapes: PartMesh[][]): Slider[] {
  const track = onOneTrack(mech);
  if (!track) return [];
  const floor = Math.max(...track.map((p) => p.y));
  const loose = new Set(mech.loose);
  const rolls = new Set(mech.treads.map((t) => t.body));
  const low = new Map<number, { part: number; y: number }>(); // of each body, its lowest part
  parts.forEach((p, part) => {
    const body = mech.bodyOf[part];
    if (loose.has(part) || rolls.has(body)) return;
    const y = lowestOf(shapes[part] ?? [], p.matrix);
    if (y > (low.get(body)?.y ?? floor - GROUND_TOLERANCE)) low.set(body, { part, y });
  });
  const skis: Slider[] = [];
  for (const [body, { part, y }] of low) {
    if (y >= floor + GROUND_TOLERANCE) return []; // drawn with its track in the air
    // The pin it hangs on: its one joint to a body that is itself off the floor.
    const pins = mech.joints.filter((j) => (j.bodyA === body || j.bodyB === body) && !low.has(j.bodyA === body ? j.bodyB : j.bodyA));
    if (pins.length !== 1 || pins[0].kind !== 'revolute' || Math.abs(pins[0].to.y - pins[0].from.y) >= GROUND_TOLERANCE) continue;
    const center = pins[0].from.clone().add(pins[0].to).multiplyScalar(0.5);
    skis.push({ part, body, center, radius: y - center.y });
  }
  const points = [...track, ...skis.map((s) => s.center.clone().setY(floor))];
  const line = points.map((p) => p.clone().sub(points[0]).setY(0));
  const along = line.reduce((a, b) => (b.length() > a.length() ? b : a)).clone().normalize();
  return line.some((p) => p.clone().addScaledVector(along, -p.dot(along)).length() > GROUND_TOLERANCE) ? skis : [];
}

// The same skis once parts have moved and the model was read afresh: each where its part has gone since.
export function skisMoved(skis: Slider[], from: { matrix: Matrix4 }[], to: { matrix: Matrix4 }[], bodyOf: number[]): Slider[] {
  return skis.map((s) => ({ ...s, body: bodyOf[s.part], center: s.center.clone().applyMatrix4(from[s.part].matrix.clone().invert()).applyMatrix4(to[s.part].matrix) }));
}

// How low a part's shape reaches, placed (LDraw y).
function lowestOf(shape: PartMesh[], placed: Matrix4): number {
  let lowest = -Infinity;
  const p = new Vector3();
  for (const m of shape) {
    const to = placed.clone().multiply(m.matrix);
    const position = m.geometry.getAttribute('position');
    for (let k = 0; k < position.count; k++) lowest = Math.max(lowest, p.fromBufferAttribute(position, k).applyMatrix4(to).y);
  }
  return lowest;
}
