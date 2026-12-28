// Braces that miss their pin by a hair (the orchestrator's ruling of 2026-12-10, from Erik's report on the 852).
//
// The 852 Helicopter's skids hang on struts, a parallelogram each side, locked by a brace: an axle with an axle
// joiner at each end, the lower one turning on the front strut, the upper one on the frame's pin. In the file the
// upper joiner's hole (p319, and p327 on the other side) lies 1.10 LDU off the pin's axis (p107, p110), more than
// AXIS_TOLERANCE, so no joint was read there, the brace hung on its lower joint alone, and the skids swung fore and
// aft on their struts. The miss is no pose: no turn about the brace's joint, nor of the strut, brings the hole onto
// the pin (the hole lies 143.98 LDU from the brace's joint axis, the pin 145.05), and the lower joiner sits tight
// between two others on its axle. The parts as made flex that much, and the brace goes on all the same.
//
// A body that hangs on one joint, with a free round hole parallel to a round pin of exactly one other body,
// overlapping it by OVERLAP or more along the axis, the axes more than AXIS_TOLERANCE and at most BRACE_REACH apart:
// the pin joins the hole, turning in it, on the pin's own axis. A hole near the pins of two bodies is not taken.
//
// A long brace may miss by more: BRACE_SHARE of the way from its joint to the hole. What gives is the brace's
// length and the play in its holes, and both grow with the length: more LDU for every brace would join a short
// one to a pin it was never on. The 8289's ladder is unfolded by a rod 379 LDU long (p931), drawn 1.73 LDU past
// its pin (p927), 0.46 percent; the next brace past BRACE_REACH in all the sets misses by 1.40 percent of its
// length (tests/brace-pins.test.ts names what this adds). Nothing is moved: the ladder lies folded as drawn.

import { Vector3 } from 'three';
import type { Connection, Joint } from '../mechanism.ts';
import { AXIS_TOLERANCE, type WorldCylinder } from './shared.ts';

// How far a hole's axis may lie off its pin's, in LDU, or as a share of the way from the brace's joint, whichever is more.
export const BRACE_REACH = 1.5;
export const BRACE_SHARE = 0.005;
// How much of the hole the pin must reach along its axis, in LDU.
const OVERLAP = 10;

const length = (c: WorldCylinder) => c.secs.reduce((a, s) => a + s.length, 0);
const round = (c: WorldCylinder) => c.secs.some((s) => s.shape === 'R' && Math.abs(s.radius - 6) < AXIS_TOLERANCE + 0.1);

export function bracePins(cyls: WorldCylinder[], connections: Connection[], bodyOf: number[], joints: Joint[]): Connection[] {
  const count = new Map<number, number>();
  const jointOf = new Map<number, Joint>();
  for (const j of joints) {
    for (const b of [j.bodyA, j.bodyB]) {
      count.set(b, (count.get(b) ?? 0) + 1);
      jointOf.set(b, j);
    }
  }
  const pins = cyls.filter((c) => c.gender === 'M' && round(c));
  const added: Connection[] = [];
  for (const hole of cyls) {
    const body = bodyOf[hole.part];
    if (hole.gender !== 'F' || body === 0 || count.get(body) !== 1 || !round(hole)) continue;
    const len = length(hole);
    // How far the hole lies from the axis of the brace's one joint.
    const joint = jointOf.get(body)!;
    const axis = joint.to.clone().sub(joint.from).normalize();
    const arm = hole.start.clone().sub(joint.from).cross(axis).length();
    const reach = Math.max(BRACE_REACH, BRACE_SHARE * arm);
    // Already joined at this hole: a connection of this part whose ends lie on the hole's axis.
    const onAxis = (v: Vector3) => {
      const w = v.clone().sub(hole.start);
      return w.addScaledVector(hole.dir, -w.dot(hole.dir)).length() < 1;
    };
    if (connections.some((c) => (c.female === hole.part || c.male === hole.part) && onAxis(c.from) && onAxis(c.to))) continue;
    const found: Connection[] = [];
    for (const pin of pins) {
      if (bodyOf[pin.part] === body || Math.abs(pin.dir.dot(hole.dir)) < 0.995) continue;
      const w = pin.start.clone().sub(hole.start);
      const a0 = w.dot(hole.dir);
      const miss = w.clone().addScaledVector(hole.dir, -a0).length();
      if (miss <= AXIS_TOLERANCE || miss > reach) continue;
      const a1 = a0 + length(pin) * pin.dir.dot(hole.dir);
      const lo = Math.max(0, Math.min(a0, a1));
      const hi = Math.min(len, Math.max(a0, a1));
      if (hi - lo < OVERLAP) continue;
      // The joint on the pin's axis, over the part of the hole it reaches.
      const at = (t: number) => pin.start.clone().add(hole.dir.clone().multiplyScalar(t - a0));
      found.push({ male: pin.part, female: hole.part, kind: 'revolute', from: at(lo), to: at(hi), ...(miss > BRACE_REACH ? { stretched: miss } : {}) });
    }
    if (found.length && new Set(found.map((c) => bodyOf[c.male])).size === 1) added.push(found[0]);
  }
  return [...added, ...bracesWithThePin(cyls, bodyOf, joints, count, added)];
}

// The same rule the other way round: the brace carries the pin, and the hole it misses is in the other part (the
// orchestrator's ruling of 2026-12-27). The 42050's bodywork hangs two links down (p831, p832), each with a pin at its
// lower end (p833, p834), into the end holes of the lever's bent links (p548, p398; step 174 circles both joints).
// The file misses by 1.03 LDU, 120 LDU from the link's own joint, so the lever turned and the bodywork did not lift.
//
// Here a second limit holds as well: the miss is at most PIN_SHARE of the way from the brace's own joint to the pin.
// Without it the rule joined the two halves of a universal joint in the 42029 (p654, p650), whose function 7 then
// failed. The 1 percent is a judgement, fitted to these figures over all the sets on 2026-12-27, not a measure of the
// plastic: it stands between the 42050's 0.86 percent, which it must join, and the 42131's 1.56 (p6757, p6770), the
// next above it. The braces taken before stay under it too: the 852's miss by 0.76 percent, the 8289's by 0.46.
export const PIN_SHARE = 0.01;

function bracesWithThePin(cyls: WorldCylinder[], bodyOf: number[], joints: Joint[], count: Map<number, number>, joined: Connection[]): Connection[] {
  const holes = cyls.filter((c) => c.gender === 'F' && round(c));
  const added: Connection[] = [];
  for (const pin of cyls) {
    const body = bodyOf[pin.part];
    if (pin.gender !== 'M' || body === 0 || count.get(body) !== 1 || !round(pin)) continue;
    if (joined.some((c) => c.male === pin.part)) continue;
    // How far the pin lies from the axis of the brace's one joint.
    const joint = joints.find((j) => j.bodyA === body || j.bodyB === body)!;
    const axis = joint.to.clone().sub(joint.from).normalize();
    const arm = pin.start.clone().sub(joint.from).cross(axis).length();
    const reach = Math.min(BRACE_REACH, PIN_SHARE * arm);
    const found: Connection[] = [];
    for (const hole of holes) {
      if (bodyOf[hole.part] === body || Math.abs(pin.dir.dot(hole.dir)) < 0.995) continue;
      const w = pin.start.clone().sub(hole.start);
      const a0 = w.dot(hole.dir);
      const miss = w.clone().addScaledVector(hole.dir, -a0).length();
      if (miss <= AXIS_TOLERANCE || miss > reach) continue;
      const a1 = a0 + length(pin) * pin.dir.dot(hole.dir);
      const lo = Math.max(0, Math.min(a0, a1));
      const hi = Math.min(length(hole), Math.max(a0, a1));
      if (hi - lo < OVERLAP) continue;
      // The joint on the pin's axis, over the part of the hole it reaches.
      const at = (t: number) => pin.start.clone().add(hole.dir.clone().multiplyScalar(t - a0));
      found.push({ male: pin.part, female: hole.part, kind: 'revolute', from: at(lo), to: at(hi) });
    }
    if (found.length && new Set(found.map((c) => bodyOf[c.female])).size === 1) added.push(found[0]);
  }
  return added;
}
