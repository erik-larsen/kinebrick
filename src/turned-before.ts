// The turns a model's joints made before its mechanism was read afresh from where the parts then
// stood. A joint's angle is 0 where its mechanism was read, so after such a reading (gears that came
// into mesh, see meshAfresh in main.ts) the angles alone no longer say how far a part is from its
// place as loaded: the 952 Tractor's hitch lever, lowered 1.39 rad on to its power take-off, read 0
// there, and the Mechanisms card, which puts back what a row's first steps set, took it for back.

import type { Matrix4, Vector3 } from 'three';
import type { Joint, Mechanism } from './mechanism.ts';

// For each joint of `mech`, the mechanism read afresh, the turns of the same joint of the one it
// replaces (`was`, its joints' turns as given, those from before its own reading counted in), 0 for a
// joint that one did not have. The same joint joins the same bodies about the same line. A body is
// taken for the old one that most of its parts were on: a part may be read on another now (the 952
// Tractor's pin p233, on the frame first, and then on the hitch lever it holds); where two old bodies
// gave it as many parts, for either. A body read as two now is the old one in both. And the joint may be
// at another point of its line, as a part slid along its axle takes its joint with it; and a part
// asked to slide is on a slide till it has slid, which keeps its turns for the joint it then turns on
// again. `placeNow` says where the old one's body stood when the new one was read (none: as built).
export function turnedBefore(mech: Mechanism, was: Mechanism, turns: number[], placeNow?: (body: number) => Matrix4): number[] {
  const onLine = (j: Joint) => j.kind === 'revolute' || j.kind === 'slide';
  const direction = (from: Vector3, to: Vector3) => to.clone().sub(from).normalize();
  const old = was.joints.map((j, i) => {
    const place = placeNow?.(j.bodyA);
    const [from, to] = place ? [j.from.clone().applyMatrix4(place), j.to.clone().applyMatrix4(place)] : [j.from, j.to];
    return { j, from, along: direction(from, to), turn: turns[i] };
  }).filter((o) => onLine(o.j) && o.turn !== 0);
  const bodiesBefore = (body: number) => {
    const count = new Map<number, number>();
    for (const part of mech.bodies[body].parts) count.set(was.bodyOf[part], (count.get(was.bodyOf[part]) ?? 0) + 1);
    const most = Math.max(...count.values());
    return [...count.keys()].filter((b) => count.get(b) === most);
  };
  return mech.joints.map((j) => {
    if (!onLine(j)) return 0;
    const [a, b] = [bodiesBefore(j.bodyA), bodiesBefore(j.bodyB)];
    const along = direction(j.from, j.to);
    for (const o of old) {
      const sameWay = a.includes(o.j.bodyA) && b.includes(o.j.bodyB);
      if (!sameWay && !(b.includes(o.j.bodyA) && a.includes(o.j.bodyB))) continue;
      const off = j.from.clone().sub(o.from);
      const across = off.sub(along.clone().multiplyScalar(off.dot(along))).length();
      const facing = along.dot(o.along);
      // Its turn is of its second body on its first, about its line: the other way round where either is.
      if (Math.abs(facing) > 0.999 && across < 0.1) return o.turn * (sameWay ? 1 : -1) * Math.sign(facing);
    }
    return 0;
  });
}
