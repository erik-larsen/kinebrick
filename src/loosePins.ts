// Loose pins: the pins, bushes, axles and connectors that can only spin in place. Nothing in the model
// asks how far one has turned, and no one can see it, but each costs the solver a way to move in every
// question of a drag: 4,859 bodies in our 187 sets, 255 of the 42082's 602 (26 December 2026). So a
// drag takes each as turning with what it hangs on (see Drag.loosePins in kinematics.ts); a pin that
// the hand itself takes hold of still turns, and so do they all once a drag goes on play (see
// Kinematics.letPinsGo).

import { Matrix4, Vector3 } from 'three';
import type { PartMesh } from './collisions.ts';
import type { Mechanism } from './mechanism.ts';

// How far a loose pin's parts may reach from the line it spins on, in LDU. Of the 4,859 bodies this
// takes, nearly all reach 6 to 11: pins 8 to 10, bushes and axles with bushes 9 to 11. Only 13 lie
// between 11 and 13.4, so the figure cuts through a gap. Beyond it come the angle connectors (32034) and
// the long pin with a hole through its middle (87082) at 13.5, small wheels (42610) at 14, then plates,
// levers and beams, whose turning can be seen: 1,648 bodies in our sets, left as they are.
export const PIN_REACH = 13;

// How far a joint may be off the line of the others, in LDU.
const ON_LINE = 0.5;

// The bodies that can only spin in place: those
// - whose joints all turn, on one line (within ON_LINE);
// - whose every part has a shape that reaches PIN_REACH or less from that line;
// - that carry no gear, and that no other drive takes hold of (see drivenBodies);
// - that are no frame.
export function findLoosePins(mech: Mechanism, parts: { matrix: Matrix4 }[], shapes: PartMesh[][]): number[] {
  const driven = drivenBodies(mech);
  const ends: Vector3[][] = mech.bodies.map(() => []); // both ends of each joint of each body
  const others = new Set<number>(); // the bodies with a joint that isn't a turning one
  for (const j of mech.joints) {
    for (const body of [j.bodyA, j.bodyB]) {
      if (j.kind === 'revolute') ends[body].push(j.from, j.to);
      else others.add(body);
    }
  }
  return mech.bodies.flatMap((body, b) => {
    if (!ends[b].length || others.has(b) || driven.has(b)) return [];
    // The line of the longest joint.
    let [from, to] = ends[b];
    for (let k = 2; k < ends[b].length; k += 2) if (ends[b][k].distanceTo(ends[b][k + 1]) > from.distanceTo(to)) [from, to] = [ends[b][k], ends[b][k + 1]];
    const along = to.clone().sub(from).normalize();
    const offLine = (p: Vector3) => {
      const w = p.clone().sub(from);
      return w.addScaledVector(along, -w.dot(along)).length();
    };
    if (along.length() < 0.5 || ends[b].some((p) => offLine(p) >= ON_LINE)) return [];
    const small = body.parts.every((i) => shapes[i]?.length > 0 && shapes[i].every((mesh) => {
      const place = parts[i].matrix.clone().multiply(mesh.matrix);
      const points = mesh.geometry.getAttribute('position');
      const p = new Vector3();
      for (let k = 0; k < points.count; k++) if (offLine(p.fromBufferAttribute(points, k).applyMatrix4(place)) > PIN_REACH) return false;
      return true;
    }));
    return small ? [b] : [];
  });
}

// The bodies that something besides their joints takes hold of: gears, tyres, universal joints, chains,
// strings and the rest, and the frames.
export function drivenBodies(mech: Mechanism): Set<number> {
  const strings = mech.strings.flatMap((s) => [...s.pulleys.map((w) => w.body), s.end.body, ...(s.drum ? [s.drum.body] : []), ...(s.start ? [s.start.body] : []), ...(s.hook ? [s.hook.body] : [])]);
  return new Set([
    ...(mech.frames ?? [0]),
    ...mech.gears.map((g) => g.body),
    ...mech.treads.map((t) => t.body),
    ...(mech.sliders ?? []).map((s) => s.body),
    ...(mech.riders ?? []).map((r) => r.body),
    ...(mech.selectors ?? []).map((i) => mech.bodyOf[i]),
    ...mech.couplings.flatMap((c) => [c.bodyA, c.bodyB]),
    ...(mech.differentials ?? []).flatMap((d) => [d.casing, ...d.sides, ...d.satellites]),
    ...mech.loops.flatMap((l) => l.wheels.flatMap((w) => [w.body, w.mount])),
    ...strings,
    ...(mech.bands ?? []).flatMap((b) => [b.bodyA, b.bodyB]),
    ...(mech.steppers ?? []).flatMap((s) => [s.wheel, s.pawl, ...s.carriers]),
    ...(mech.pinWheels ?? []).flatMap((w) => [w.wheel, ...w.lobeBodies]),
    ...(mech.kickers ?? []).flatMap((k) => [k.arm, k.wheel]),
    ...mech.screws.flatMap((s) => [s.input, s.piston]),
    ...mech.rests.flatMap((r) => [r.body, ...r.on.map((o) => o.body)]),
    ...(mech.caught ?? []).flatMap((c) => [c.arm, ...c.rods]),
  ]);
}
