// Pistons and shock absorbers: a piston block sliding in the bricks round it, and a shock
// absorber sliding in its cylinder between its end stops.

import { Vector3 } from 'three';
import { PlacedPart } from '../ldr.ts';
import type { Connection } from '../mechanism.ts';
import type { ConnectionTable } from '../connections.ts';
import { hasNoSpring, isSpringPart, springOf } from '../springs.ts';
import { AIR_CYLINDERS } from './airCylinders.ts';
import { ALIGN_TOLERANCE, ANGLE_TOLERANCE, AXIS_TOLERANCE, axialOverlap, LOOSE_ALIGN_TOLERANCE, rigidGroups, type WorldCylinder } from './shared.ts';

// A shock absorber in two parts: its rod slides in its cylinder along their shared axis, and
// may turn in it (a strut that is also a kingpin; pins at both its ends keep a rod from spinning
// elsewhere). It moves as far as what it's fixed to is moved, between its end stops, rod fully in
// and fully out, and its spring brings it back to where it was built when let go (decision 755, see
// Kinematics.settleStep; its spring and class from data/springs.json, see springOf: a pump's base
// has none, and the drag doesn't hold it at its length: a crank works it). Its end stops are what the
// cylinder's part data gives (see ConnectionTable.shocks). A rod is in its cylinder when its
// origin lies on the cylinder's axis, the rod placed the same way round, within those stops.
// On the axis is within ALIGN_TOLERANCE of it. A rod and a cylinder that have no other so near get a
// second chance within LOOSE_ALIGN_TOLERANCE, as loose parts have (see looseFits): two of the 42125's
// are built 1.002 LDU off, two of the 8466's 1.017, and each came apart into two loose parts. The
// nearer bound keeps a pin from catching two holes side by side; a rod fits only its own cylinder.
export function shockAbsorbers(parts: PlacedPart[], table: ConnectionTable, nameOf: (name: string) => string): Connection[] {
  const result: Connection[] = [];
  const at = (i: number) => new Vector3().setFromMatrixPosition(parts[i].matrix);
  // The rods and cylinders with a partner on their axis.
  const partnered = new Set<number>();
  parts.forEach((cylinder, c) => {
    for (const shock of table.shocks?.[nameOf(cylinder.name)] ?? []) {
      const out = new Vector3(...shock.dir).transformDirection(cylinder.matrix).normalize();
      parts.forEach((rod, r) => {
        if (r === c || nameOf(rod.name) !== shock.rod || new Vector3(...shock.dir).transformDirection(rod.matrix).normalize().cross(out).length() > ANGLE_TOLERANCE) return;
        const offset = at(r).sub(at(c));
        const along = offset.dot(out);
        if (offset.addScaledVector(out, -along).length() > ALIGN_TOLERANCE || along < shock.from - ALIGN_TOLERANCE || along > shock.to + ALIGN_TOLERANCE) return;
        partnered.add(r).add(c);
      });
    }
  });
  parts.forEach((cylinder, c) => {
    for (const shock of table.shocks?.[nameOf(cylinder.name)] ?? []) {
      const out = new Vector3(...shock.dir).transformDirection(cylinder.matrix).normalize();
      parts.forEach((rod, r) => {
        if (r === c || nameOf(rod.name) !== shock.rod) return;
        // Placed the same way round: the rod's own axis along the cylinder's.
        if (new Vector3(...shock.dir).transformDirection(rod.matrix).normalize().cross(out).length() > ANGLE_TOLERANCE) return;
        const offset = at(r).sub(at(c));
        const along = offset.dot(out);
        if (offset.addScaledVector(out, -along).length() > (partnered.has(r) || partnered.has(c) ? ALIGN_TOLERANCE : LOOSE_ALIGN_TOLERANCE)) return;
        if (along < shock.from - ALIGN_TOLERANCE || along > shock.to + ALIGN_TOLERANCE) return;
        // Measured into the cylinder from the rod's origin: it may go in as far as `from`, out
        // as far as `to`, and ALIGN_TOLERANCE beyond either, the tolerance the rod is found in its
        // cylinder with: a rod built at an end stop, as a complete shock absorber places it (the
        // 76537 at 110 LDU, fully out), would otherwise stop the first motion that stretches it
        // by a hair (the 42077's steering).
        const from = at(r);
        const [inward, outward] = [Math.max(0, along - shock.from) + ALIGN_TOLERANCE, Math.max(0, shock.to - along) + ALIGN_TOLERANCE];
        // Its spring (decision 755, see springOf): the spring parts on its axis, nearest first, within
        // its length of the cylinder's origin either way, and the submodels it is in.
        const beside = springPartsOn(parts, nameOf, at(c), out, shock.to).map((i) => nameOf(parts[i].name));
        const spring = springOf(nameOf(cylinder.name), beside, [cylinder.submodel, ...(cylinder.within ?? [])].filter((x): x is string => !!x));
        result.push({ male: r, female: c, kind: 'slide', turns: true, ...(hasNoSpring(nameOf(cylinder.name)) ? {} : { springHeld: true }), ...(spring ? { spring } : {}), from, to: from.clone().sub(out), extents: { male: [0, 0], female: [-outward, inward], overlap: 0 } });
      });
    }
  });
  return result;
}

// The spring parts on the axis `out` (a unit vector) of a cylinder whose origin is `from`, nearest it first, within
// `reach` of it either way.
function springPartsOn(parts: PlacedPart[], nameOf: (name: string) => string, from: Vector3, out: Vector3, reach: number): number[] {
  return parts
    .map((p, i) => {
      const o = new Vector3().setFromMatrixPosition(p.matrix).sub(from);
      const a = o.dot(out);
      return { i, a, off: o.addScaledVector(out, -a).length(), name: nameOf(p.name) };
    })
    .filter(({ a, off, name }) => off <= ALIGN_TOLERANCE && Math.abs(a) <= reach + ALIGN_TOLERANCE && isSpringPart(name))
    .sort((x, y) => Math.abs(x.a) - Math.abs(y.a))
    .map(({ i }) => i);
}

// The coils drawn round shock absorbers, each with the rod it rides with. No connection data places a coil, so
// each rode with whatever was nearest it: of the 62 in the 20 sets that have them, 58 with neither half of their
// shock absorber, and the 8865 Test Car's front arms met one of those after a quarter of their travel. With
// the rod, as all 16 coils drawn in a shock absorber pressed in lie at the rod's seat, the cylinder's seat
// inside them; the others, drawn full out, touch both. A coil keeps its length: the cylinder's seat slides
// into it as the rod goes in.
export function coilsOnRods(parts: PlacedPart[], shocks: Connection[], nameOf: (name: string) => string): Map<number, number> {
  const result = new Map<number, number>();
  for (const s of shocks) {
    const cylinder = new Vector3().setFromMatrixPosition(parts[s.female].matrix);
    const out = s.from.clone().sub(s.to).normalize();
    // A coil lies between the cylinder's origin and the rod's.
    const reach = s.from.clone().sub(cylinder).dot(out);
    for (const i of springPartsOn(parts, nameOf, cylinder, out, reach)) result.set(i, s.male);
  }
  return result;
}

// How much of a square rod stays in its bore at the least, pulled out: a stud's width.
const STAYS_IN = 20;

// A square rod in a square bore closed at one end that no shock absorber's data covers (a crane
// arm's inner beam in its outer arm, 32278 in 57779: a telescopic boom) slides in it, held by
// friction at the length it was built at (see Joint.springHeld): a hand pulls it out or pushes it
// in, and nothing else moves it. It goes in as far as the closed end, and out as long as a stud's
// width of it stays in. `shocks`: the connections shockAbsorbers made, whose parts this leaves alone.
export function squareRodsInBores(cyls: WorldCylinder[], shocks: Connection[]): Connection[] {
  const taken = new Set(shocks.flatMap((c) => [c.male, c.female]));
  const square = (c: WorldCylinder, gender: string, caps: string) => c.gender === gender && c.caps === caps && c.secs.length === 1 && c.secs[0].shape === 'S' && c.secs[0].radius > 6;
  const result: Connection[] = [];
  for (const rod of cyls.filter((c) => square(c, 'M', 'none') && !taken.has(c.part))) {
    for (const bore of cyls.filter((c) => square(c, 'F', 'one') && c.part !== rod.part && !taken.has(c.part) && Math.abs(c.secs[0].radius - rod.secs[0].radius) < AXIS_TOLERANCE)) {
      const overlap = axialOverlap(rod, bore);
      if (!overlap) continue;
      // The rod's two ends along the bore, from its open end (its start) to its closed one.
      const ends = [0, rod.secs[0].length].map((at) => rod.start.clone().addScaledVector(rod.dir, at).sub(bore.start).dot(bore.dir));
      const inward = Math.max(0, bore.secs[0].length - Math.max(...ends)) + ALIGN_TOLERANCE;
      const outward = Math.max(0, Math.max(...ends) - STAYS_IN) + ALIGN_TOLERANCE;
      const from = overlap.from.clone();
      result.push({ male: rod.part, female: bore.part, kind: 'slide', springHeld: true, from, to: from.clone().add(bore.dir), extents: { male: [0, 0], female: [-outward, inward], overlap: 0 } });
    }
  }
  return result;
}

// A piston with no cylinder of its own to slide in, such as the old 2x2 piston block, whose
// cylinder is a square of bricks around it, slides along its own axis (its y) against the
// part nearest to it that it isn't connected to. Not an axle, an axle pin or an axle hole: the
// walls are bricks and plates, and an axle pin beside the piston may turn (the 8865's, holding
// the top of a cylinder bank).
export function guidedPistons(parts: PlacedPart[], roles: string[], cyls: WorldCylinder[], connections: Connection[]): Connection[] {
  const guided: Connection[] = [];
  roles.forEach((role, piston) => {
    if (role !== 'piston' || connections.some((c) => c.kind === 'slide' && (c.male === piston || c.female === piston))) return;
    // Not the piston, nor anything fixed to what it's connected to (its connecting rod).
    const group = rigidGroups(parts.length, connections);
    const touching = new Set(connections.flatMap((c) => (c.male === piston ? [group[c.female]] : c.female === piston ? [group[c.male]] : [])));
    touching.add(group[piston]);
    const at = new Vector3().setFromMatrixPosition(parts[piston].matrix);
    let nearest: WorldCylinder | null = null;
    for (const c of cyls) {
      if (touching.has(group[c.part]) || c.secs.some((s) => s.shape === 'A')) continue;
      if (!nearest || c.start.distanceTo(at) < nearest.start.distanceTo(at)) nearest = c;
    }
    if (!nearest) return;
    const axis = new Vector3(0, 1, 0).transformDirection(parts[piston].matrix);
    guided.push({ male: piston, female: nearest.part, kind: 'slide', from: at, to: at.clone().add(axis) });
  });
  return guided;
}

// Whether two parts are a piston rod and its cylinder, by the table's pairs (shock absorbers and pumps, and
// air cylinders), but the rod was not found to slide in it. The function check never counts such a rod as
// moved against its cylinder: the 42043's pump rod could go round with its crank, beside its cylinder, and pass.
export function rodApart(parts: PlacedPart[], connections: Connection[], table: ConnectionTable, nameOf: (name: string) => string, rod: number, cylinder: number): boolean {
  const rodName = nameOf(parts[rod].name);
  const cylinderName = nameOf(parts[cylinder].name);
  const pair = table.shocks?.[cylinderName]?.some((s) => s.rod === rodName) || AIR_CYLINDERS[cylinderName]?.pistons.includes(rodName);
  return !!pair && !connections.some((c) => c.kind === 'slide' && c.male === rod && c.female === cylinder);
}
