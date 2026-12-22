// The turns a model's joints made before its mechanism was read afresh from where the parts then
// stood. A joint's angle is 0 where its mechanism was read, so after such a reading (gears that came
// into mesh, see meshAfresh in main.ts) the angles alone no longer say how far a part is from its
// place as loaded: the 952 Tractor's hitch lever, lowered 1.39 rad on to its power take-off, read 0
// there, and the Mechanisms card, which puts back what a row's first steps set, took it for back.

import type { Matrix4 } from 'three';
import type { Mechanism } from './mechanism.ts';

// For each joint of `mech`, the mechanism read afresh, the turns of the same joint of the one it
// replaces (`was`, its joints' turns as given, those from before its own reading counted in), 0 for a
// joint that one did not have. The same joint joins the same bodies, by their parts, at the same
// place: `placeNow` says where the old one's body stood when the new one was read (none: as built).
export function turnedBefore(mech: Mechanism, was: Mechanism, turns: number[], placeNow?: (body: number) => Matrix4): number[] {
  const old = (body: number) => was.bodyOf[mech.bodies[body].parts[0]];
  const from = was.joints.map((j) => (placeNow ? j.from.clone().applyMatrix4(placeNow(j.bodyA)) : j.from));
  return mech.joints.map((j) => {
    const [a, b] = [old(j.bodyA), old(j.bodyB)];
    const k = was.joints.findIndex((w, i) => w.kind === j.kind && ((w.bodyA === a && w.bodyB === b) || (w.bodyA === b && w.bodyB === a)) && from[i].distanceTo(j.from) < 0.1);
    if (k < 0) return 0;
    return was.joints[k].bodyA === a ? turns[k] : -turns[k];
  });
}
