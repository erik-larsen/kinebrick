// Pneumatic cylinders: a piston that slides in its cylinder's bore (decision 512, pneumatics B2a).
// Read before this, a cylinder and its piston were two parts, each pinned only at its own end, with
// nothing between them, so the arm they sit in moved freely and the two dangled (the 8862's three
// cylinders). Here each cylinder takes the piston on its axis, and the two are read as a slide with
// the stroke as its ends: a strut with ends. Nothing drives the slide yet (B2b couples a valve to it).

import { Vector3 } from 'three';
import type { PlacedPart } from '../ldr.ts';
import type { Connection } from '../mechanism.ts';
import { ACTUATOR_REACH } from './actuators.ts';

// The cylinders, by their part: the pistons that fit each, and where the piston stands in it, as
// the piston's y in the cylinder's own coordinates, retracted and extended (the piston goes out
// along the cylinder's -y). Every figure from the LDraw library's shortcuts of the whole cylinder,
// which place the cylinder and its piston retracted (-f1) and extended (-f2); the source of each
// is given. A piston part and the same piston with its gasket (c01) share their coordinates.
const ROD_2X2 = ['2796.dat', '2796c01.dat'];
const ROD_1X1 = ['2944.dat', '2944c01.dat'];
// A cylinder that the library builds with a separate cap (2795, the 2 x 2 x 1 cap with port slot) has
// the cap's place too, as its y in the cylinder's coordinates (`cap`).
export const AIR_CYLINDERS: Record<string, { pistons: string[]; stroke: [number, number]; source: string; cap?: number }> = {
  // 2793c01-f1/-f2: 2793c03 at 0, 2796c01 at y -120 and -188.
  '2793c03.dat': { pistons: ROD_2X2, stroke: [-120, -188], source: '2793c01-f1.dat, 2793c01-f2.dat' },
  // The same, through 2793c03, which places 2793 at y 14: the piston at -134 and -202 from 2793.
  // Its cap: 2793c03 places 2793 at y 14 and 2795 at -106, -120 from 2793.
  '2793.dat': { pistons: ROD_2X2, stroke: [-134, -202], source: '2793c01-f1.dat, 2793c01-f2.dat, 2793c03.dat', cap: -120 },
  // 47224c01-f1/-f2: 47224 at 0, 2795 (its cap) at y -106, 2796c01 at y -120 and -188.
  '47224.dat': { pistons: ROD_2X2, stroke: [-120, -188], source: '47224c01-f1.dat, 47224c01-f2.dat', cap: -106 },
  // 74981-f1/-f2: 2947a at 0, 2944c01 at y -78 and -116.
  '2947a.dat': { pistons: ROD_1X1, stroke: [-78, -116], source: '74981-f1.dat, 74981-f2.dat' },
  // 19475-f1/-f2: 2947bc01 at 0 (which places 2947b at 0), 2944c01 at y -78 and -116.
  '2947b.dat': { pistons: ROD_1X1, stroke: [-78, -116], source: '19475-f1.dat, 19475-f2.dat, 2947bc01.dat' },
  '2947bc01.dat': { pistons: ROD_1X1, stroke: [-78, -116], source: '19475-f1.dat, 19475-f2.dat' },
  // 19478-f1/-f2: 19466c01 at 0 (which places 19466 at 0), 19467c01 at y -200 and -320.
  '19466c01.dat': { pistons: ['19467.dat', '19467c01.dat'], stroke: [-200, -320], source: '19478-f1.dat, 19478-f2.dat' },
  '19466.dat': { pistons: ['19467.dat', '19467c01.dat'], stroke: [-200, -320], source: '19478-f1.dat, 19478-f2.dat, 19466c01.dat' },
  // 127c01-f1/-f2: 4701 at y -14, 337 at y -120 and -192: -106 and -178 from 4701.
  '4701.dat': { pistons: ['337.dat'], stroke: [-106, -178], source: '127c01-f1.dat, 127c01-f2.dat' },
};

export interface AirCylinder {
  cylinder: number; // the cylinder's part
  piston: number; // its piston's part
  axis: Vector3; // the way the piston goes out, in the model's coordinates
  stroke: [number, number]; // how far the piston may go along the axis from where it is built: in (<= 0) and out (>= 0)
  past?: number; // LDU the piston is built outside the table's stroke: the slide's end there is the built place (an erratum candidate, listed in the set's record)
}

// Each cylinder of the table with the piston of its kinds that stands on its axis, within the stroke
// (off it by at most ACTUATOR_REACH, the reach a linear actuator's piston has, measured as there:
// off the axis plus past either end), the nearest if several; a piston goes to one cylinder only,
// the nearest. Each pair is read as a slide of the piston in the cylinder, along the axis, as far as
// the stroke's ends, in place of whatever their shapes connect them by; a slide only, with no turn
// about the axis (no `turns`: with its end pins off the axis, a turning slide would let the cylinder
// and rod spin about the strut, read as play or a loose part). As a linear actuator's (see
// linearActuators), the travel always holds the place as built, a pose the real model had: where the
// table's end lies short of it, the end is the built place (decision 514), and how far past it is, is
// kept (`past`, bounded by the pairing's reach). Returns the pairs; the slides are added to `connections`.
export function airCylinders(parts: PlacedPart[], connections: Connection[]): AirCylinder[] {
  // Every candidate pair, with how far the piston is off its place.
  const candidates: { cylinder: number; piston: number; off: number; head: number }[] = [];
  parts.forEach((p, cylinder) => {
    const kind = AIR_CYLINDERS[p.name];
    if (!kind) return;
    const toCylinder = p.matrix.clone().invert();
    const [lo, hi] = [Math.min(...kind.stroke), Math.max(...kind.stroke)];
    parts.forEach((q, piston) => {
      if (!kind.pistons.includes(q.name)) return;
      const at = new Vector3().setFromMatrixPosition(q.matrix).applyMatrix4(toCylinder);
      const off = Math.hypot(at.x, at.z) + Math.max(0, lo - at.y, at.y - hi);
      if (off < ACTUATOR_REACH) candidates.push({ cylinder, piston, off, head: at.y });
    });
  });
  candidates.sort((a, b) => a.off - b.off || a.cylinder - b.cylinder);
  const taken = new Set<number>();
  const pairs: AirCylinder[] = [];
  for (const c of candidates) {
    if (taken.has(c.cylinder) || taken.has(c.piston)) continue;
    taken.add(c.cylinder);
    taken.add(c.piston);
    const m = parts[c.cylinder].matrix;
    const kind = AIR_CYLINDERS[parts[c.cylinder].name];
    // Out is -y in the cylinder's coordinates; positions along it are minus the y.
    const axis = new Vector3(0, -1, 0).transformDirection(m);
    const head = -c.head;
    const [inAt, outAt] = [-kind.stroke[0], -kind.stroke[1]];
    const stroke: [number, number] = [Math.min(0, inAt - head), Math.max(0, outAt - head)];
    const past = Math.max(0, inAt - head, head - outAt);
    for (let k = connections.length - 1; k >= 0; k--) {
      const x = connections[k];
      if ((x.male === c.piston && x.female === c.cylinder) || (x.male === c.cylinder && x.female === c.piston)) connections.splice(k, 1);
    }
    const at = new Vector3().setFromMatrixPosition(parts[c.piston].matrix);
    connections.push({ male: c.piston, female: c.cylinder, kind: 'slide', from: at, to: at.clone().addScaledVector(axis, 20), extents: { male: [0, 0], female: stroke, overlap: 0 } });
    pairs.push({ cylinder: c.cylinder, piston: c.piston, axis, stroke, ...(past > 0 ? { past } : {}) });
  }
  capsOnCylinders(parts, connections);
  return pairs;
}

// A cylinder's cap (2795), built as a part of its own at its place on the cylinder (the 8285's
// 47224c01-f1 read as its pieces; the 8110's 47224s), is part of the cylinder: fixed to it, the
// piston's rod sliding through it. Read so, in place of whatever their shapes connect the cap by to
// the cylinder and to the piston; before, it hung on the piston's rod, loose.
const CAP = '2795.dat';
function capsOnCylinders(parts: PlacedPart[], connections: Connection[]): void {
  const taken = new Set<number>();
  parts.forEach((p, cylinder) => {
    const capAt = AIR_CYLINDERS[p.name]?.cap;
    if (capAt === undefined) return;
    const want = new Vector3(0, capAt, 0).applyMatrix4(p.matrix);
    const cap = parts.findIndex((q, i) => q.name === CAP && !taken.has(i) && new Vector3().setFromMatrixPosition(q.matrix).distanceTo(want) < ACTUATOR_REACH);
    if (cap < 0) return;
    taken.add(cap);
    // The cap's fits with the cylinder and with any piston go; the cylinder holds it.
    for (let k = connections.length - 1; k >= 0; k--) {
      const x = connections[k];
      const other = x.male === cap ? x.female : x.female === cap ? x.male : -1;
      if (other === cylinder || (other >= 0 && AIR_PISTONS.has(parts[other].name))) connections.splice(k, 1);
    }
    connections.push({ male: cap, female: cylinder, kind: 'rigid', from: want, to: want.clone() });
  });
}
const AIR_PISTONS = new Set(Object.values(AIR_CYLINDERS).flatMap((k) => k.pistons));

// A pump built of a one-port cylinder's pieces (the 1984 sets'): 4701, 127, 128 and 337, as a
// cylinder is, with a spring on the rod, which a cylinder has not (the library's 127c02 and 127c03
// pumps have 70184 or u9351; the 8851's p583 has 108, the old shock absorber's spring, at y -173).
// Read so, it is a pump: the air lines end at it as at any pump, and the air never drives it. Its
// rod still slides in it (airCylinders pairs it), as a pump's plunger does. The 4701s with a
// spring on their axis, between the base and the rod's farthest reach.
const SPRINGS = new Set(['108.dat', '70184-f1.dat', '70184-f2.dat', 'u9351-f1.dat', 'u9351-f2.dat']);
export function springPumps(parts: PlacedPart[]): Set<number> {
  const pumps = new Set<number>();
  parts.forEach((p, base) => {
    if (p.name !== '4701.dat') return;
    const toBase = p.matrix.clone().invert();
    const reach = Math.min(...AIR_CYLINDERS['4701.dat'].stroke) - 60;
    const spring = parts.some((q) => {
      if (!SPRINGS.has(q.name)) return false;
      const at = new Vector3().setFromMatrixPosition(q.matrix).applyMatrix4(toBase);
      return Math.hypot(at.x, at.z) < ACTUATOR_REACH && at.y < 0 && at.y > reach;
    });
    if (spring) pumps.add(base);
  });
  return pumps;
}
