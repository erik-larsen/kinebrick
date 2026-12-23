// Racks guided along their length past their gear.

import { Vector3 } from 'three';
import { Kinematics, nullSpace } from '../kinematics.ts';
import type { Connection, Mechanism } from '../mechanism.ts';
import { findGears, findMeshes, rackMesh } from './gears.ts';
import { axialOverlap, AXIS_TOLERANCE, axleStops, findLooseParts, type WorldCylinder } from './shared.ts';

// Racks that need guiding: a rack that can still move with its gear held still, held by
// nothing that sets its path but the gear (a steering rack on tie rods, which in the real
// model slides in a channel of bricks). A rack whose linkage sets its path already (a tie bar
// fixed to the tops of two turntables) needs no guide, and a straight one would jam it.
// Returns the rack parts to guide. `kin`: the mechanism's solver, as built, if there is one already.
export function racksToGuide(mech: Mechanism, kin = new Kinematics(mech)): Set<number> {
  const guide = new Set<number>();
  for (const mesh of mech.meshes) {
    if (mesh.kind !== 'rack') continue;
    const gear = mech.gears[mesh.gearA];
    const rack = mech.gears[mesh.gearB];
    if (mech.joints.some((j) => j.kind === 'slide' && (j.bodyA === rack.body || j.bodyB === rack.body))) continue;
    if (!kin.parentLink(gear.body)) continue;
    kin.toggleFreeze(gear.body);
    const motions = kin.freeMotions();
    kin.toggleFreeze(gear.body);
    // Against the gear, in the motions that leave everything its shaft turns in still on it: the
    // 8849 Tractor's front axle, which holds its steering shaft beside the rack, rocks on that
    // shaft, the rack sliding along it as it goes, which doesn't need a guide.
    const apart = (m: number[], a: number, b: number, k: number) => m[6 * a + k] - m[6 * b + k];
    const six = [0, 1, 2, 3, 4, 5];
    const bearings = [...new Set(mountsOf(gear.part, mech.connections, gear.axis).map((p) => mech.bodyOf[p]))];
    const still = nullSpace(bearings.flatMap((b) => six.map((k) => motions.map((m) => apart(m, b, gear.body, k)))), motions.length);
    const moves = still.some((c) => six.some((k) => Math.abs(c.reduce((sum, x, i) => sum + x * apart(motions[i], rack.body, gear.body, k), 0)) > 1e-6));
    if (moves) for (const g of mech.gears) if (g.face && g.body === rack.body) guide.add(g.part);
  }
  return guide;
}

// A rack held by nothing but the gear it meshes with, such as a fork-lift's carriage riding up
// its mast, slides along its length past the gear, as if guided (the bricks either side that
// keep it in line are taken as read, as for a plate sliding on tiles). Its parts connect to the
// part the gear's axle turns in by a slide; it stops where the gear reaches the end of its
// teeth.
// `guide` names more racks to guide so, though attached (see racksToGuide).
// `onGear` names racks to leave unguided: their mesh keeps them on their gear (see racksWithNoExactSlide).
export function guidedRacks(count: number, cyls: WorldCylinder[], connections: Connection[], guide: Set<number>, onGear = new Set<number>()): Connection[] {
  const loose = new Set(findLooseParts(count, connections));
  if (loose.size === 0 && guide.size === 0) return [];
  const gears = findGears(cyls, Array.from({ length: count }, (_, i) => i));
  const guided: Connection[] = [];
  for (const rack of gears) {
    if (!rack.face || !(loose.has(rack.part) || guide.has(rack.part)) || onGear.has(rack.part)) continue;
    for (const gear of gears) {
      if (gear.face || loose.has(gear.part) || !rackMesh(gear, rack)) continue;
      const [mount] = mountsOf(gear.part, connections, gear.axis);
      if (mount === undefined) continue;
      const from = rack.center.clone();
      guided.push({ male: rack.part, female: mount, kind: 'slide', from, to: from.clone().add(rack.axis), rackGuide: true });
      break;
    }
  }
  return guided;
}

// A ring with inward teeth held by nothing but the gears inside it, such as the 42055 Bucket Wheel
// Excavator's bucket wheel, whose two rings of four 24121 each run on six pinions, turns about its
// own axis on the part one of those gears' axles turns in: the gears round it keep its middle where
// it is. Read as loose parts, it rode with whatever was nearest and could not turn. Only a ring still
// loose; one on a turntable or pins has its joint already.
export function guidedRings(count: number, cyls: WorldCylinder[], connections: Connection[]): Connection[] {
  const loose = new Set(findLooseParts(count, connections));
  if (loose.size === 0) return [];
  const gears = findGears(cyls, Array.from({ length: count }, (_, i) => i));
  if (!gears.some((g) => g.internal && loose.has(g.part))) return [];
  const guided: Connection[] = [];
  for (const mesh of findMeshes(gears)) {
    if (mesh.kind !== 'internal') continue;
    const [ring, gear] = [gears[mesh.gearA], gears[mesh.gearB]];
    if (!loose.has(ring.part) || loose.has(gear.part) || guided.some((c) => c.male === ring.part)) continue;
    const [mount] = mountsOf(gear.part, connections, gear.axis);
    if (mount === undefined) continue;
    const from = ring.center.clone();
    guided.push({ male: ring.part, female: mount, kind: 'revolute', from, to: from.clone().add(ring.axis) });
  }
  return guided;
}

// A rack that hangs on an axle along its own length slides along that axle as well as turning on it
// (the 8466 4x4 Off-Roader's steering rack 6592, whose axle lies in two frame parts and whose ends
// push the front hubs' links): its gear drives it along its teeth, which a joint that only turns
// would lock. Only where nothing else sets its path: its body is joined to the rest by turning on
// that one line, against one other body that isn't the gear's, and otherwise only by balls to links
// of other bodies. Turns those connections into slides that turn, with the room there is on the axle
// between its neighbours as their travel (as slidingOnAxles does for a part a linkage works), but
// not held at rest as those are: the gear holds the rack.
export function racksOnAxles(roles: string[], cyls: WorldCylinder[], connections: Connection[], bodyOf: number[]): void {
  if (!cyls.some((c) => c.face)) return;
  const TOUCH = 0.5; // LDU: parts along an axle this close touch
  const gears = findGears(cyls, bodyOf);
  for (const rack of gears) {
    if (!rack.face || rack.body === 0) continue;
    const meshed = gears.filter((g) => !g.face && g.body !== rack.body && rackMesh(g, rack));
    if (!meshed.length) continue;
    const own = connections.filter((c) => (bodyOf[c.male] === rack.body) !== (bodyOf[c.female] === rack.body));
    const otherOf = (c: Connection) => bodyOf[bodyOf[c.male] === rack.body ? c.female : c.male];
    const [balls, held] = [own.filter((c) => c.kind === 'ball'), own.filter((c) => c.kind !== 'ball')];
    if (!held.length) continue;
    const carrier = otherOf(held[0]);
    const offLine = (p: Vector3) => new Vector3().subVectors(p, held[0].from).cross(rack.axis).length();
    const onLine = (c: Connection) => c.kind === 'revolute' && !c.stiff && roles[c.male] === 'axle' && otherOf(c) === carrier && new Vector3().subVectors(c.to, c.from).normalize().cross(rack.axis).length() < 0.01 && offLine(c.from) < AXIS_TOLERANCE;
    if (!held.every(onLine) || balls.some((c) => otherOf(c) === carrier) || meshed.some((g) => g.body === carrier)) continue;
    // The room along the rack's axis, the way its body may slide against the carrier: each hole, on
    // its axle, between its neighbours on it that go with the axle, its stops and its ends.
    let [back, on] = [Infinity, Infinity];
    for (const c of held) {
      const axle = cyls.find((a) => a.part === c.male && a.gender === 'M' && a.dir.clone().cross(rack.axis).length() < 0.01 && offLine(a.start) < AXIS_TOLERANCE);
      if (!axle) {
        back = on = 0;
        break;
      }
      const at = (p: Vector3) => new Vector3().subVectors(p, axle.start).dot(axle.dir);
      // Where each part round the axle lies along it; the hole's part, over all its own holes there.
      const spans = cyls.flatMap((o) => {
        const overlap = o.part === axle.part ? null : axialOverlap(axle, o);
        return overlap ? [{ part: o.part, ends: [at(overlap.from), at(overlap.to)].sort((x, y) => x - y) }] : [];
      });
      const hole = [at(c.from), at(c.to), ...spans.filter((s) => s.part === c.female).flatMap((s) => s.ends)];
      const [lo, hi] = [Math.min(...hole), Math.max(...hole)];
      let [below, above] = [lo, axle.secs.reduce((sum, s) => sum + s.length, 0) - hi];
      const block = (a: number, b: number) => {
        if (b <= lo + TOUCH) below = Math.min(below, Math.max(0, lo - b));
        else if (a >= hi - TOUCH) above = Math.min(above, Math.max(0, a - hi));
        else [below, above] = [0, 0]; // something else round the axle in the hole's way
      };
      for (const s of spans) if (bodyOf[s.part] !== bodyOf[c.female]) block(s.ends[0], s.ends[1]);
      for (const [a, b] of axleStops(axle)) block(a, b);
      // The hole's room along the axle is the axle's the other way; and along the rack's axis.
      const forHole = axle.dir.dot(rack.axis) > 0 ? [below, above] : [above, below];
      const room = bodyOf[c.female] === rack.body ? forHole : [forHole[1], forHole[0]];
      [back, on] = [Math.min(back, room[0]), Math.min(on, room[1])];
    }
    if (back + on < TOUCH) continue;
    held.forEach((c, i) => {
      c.kind = 'slide';
      c.turns = true;
      if (i > 0) return; // one line, one joint: its travel once (see findJoints)
      // How far the male may slide against the female, along from -> to.
      const male: [number, number] = bodyOf[c.male] === rack.body ? [-back, on] : [-on, back];
      const way = new Vector3().subVectors(c.to, c.from).dot(rack.axis) > 0;
      c.extents = { male: [0, 0], female: way ? male : [-male[1], -male[0]], overlap: 0 };
    });
  }
}

// Of the racks guidedRacks gave a slide (loose then, or named in `guide`, see racksToGuide) and that are
// joined to another body besides, those whose slide no free motion of `mech` (lifted) moves: a straight
// guide that fights the arc their other joints set.
export function racksWithNoExactSlide(mech: Mechanism): Set<number> {
  const found = new Set<number>();
  const slideOf = (c: Connection) => mech.joints.findIndex((j) => j.kind === 'slide' && ((j.bodyA === mech.bodyOf[c.male] && j.bodyB === mech.bodyOf[c.female]) || (j.bodyB === mech.bodyOf[c.male] && j.bodyA === mech.bodyOf[c.female])));
  const asked = mech.connections.flatMap((c) => {
    if (!c.rackGuide) return [];
    const slide = slideOf(c);
    const body = mech.bodyOf[c.male];
    const joined = mech.joints.some((j, i) => i !== slide && (j.bodyA === body || j.bodyB === body));
    return slide >= 0 && joined ? [{ part: c.male }] : [];
  });
  if (!asked.length) return found;
  // Asked of the rack's gear, turned on its own joint, lifted (on the ground, a steering rack's slide
  // scrubs the tyres): no exact motion, only one on play. (Not the slide's own motion, a joint that may
  // close a loop, nor the free motions, which leave out what friction pins and motors hold: a steering
  // rack worked through them has none that slides it.)
  const kin = new Kinematics(mech, { lifted: true });
  const gearOf = (part: number) => {
    const mesh = mech.meshes.find((ms) => ms.kind === 'rack' && mech.gears[ms.gearB].part === part);
    return mesh ? mech.gears[mesh.gearA].body : -1;
  };
  const linked = asked.flatMap(({ part }) => {
    const link = kin.parentLink(gearOf(part));
    return link ? [{ part, joint: link.joint }] : [];
  });
  const turns = kin.turnExactly(linked.map((l) => l.joint));
  linked.forEach(({ part }, i) => {
    if (!turns[i]) found.add(part);
  });
  // With it, the other such racks whose gears turn on the same shaft as its gear: the two go together
  // (the 8848 Power Truck's body-tipping racks, p114 and p121, on one shaft's two gears: with p114 off
  // its straight guide alone, p121's still slid, the lever went 0.55 rad on play and the body came back
  // 57.5 LDU out; with both, 0.53 rad with no play, back to 0.27).
  const shaftOf = (part: number) => {
    const mesh = mech.meshes.find((ms) => ms.kind === 'rack' && mech.gears[ms.gearB].part === part);
    return mesh ? mech.gears[mesh.gearA].body : -1;
  };
  const shafts = new Set([...found].map(shaftOf).filter((b) => b >= 0));
  for (const { part } of asked) if (shafts.has(shaftOf(part))) found.add(part);
  return found;
}

// The parts a gear's axle turns in: from the gear, through what's rigidly fixed to it, to the
// other side of each turning connection about the gear's own axis (not a universal joint's
// cross turning in a pin hole of an end fixed to the axle, across it: the 8448's steering
// pinion, whose rack was guided along the cross, decision 538).
function mountsOf(gear: number, connections: Connection[], axis: Vector3): number[] {
  const fixed = new Set([gear]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const c of connections) {
      if (c.kind !== 'rigid') continue;
      for (const [a, b] of [[c.male, c.female], [c.female, c.male]]) {
        if (fixed.has(a) && !fixed.has(b)) {
          fixed.add(b);
          grew = true;
        }
      }
    }
  }
  const along = (c: Connection) => new Vector3().subVectors(c.to, c.from).normalize().cross(axis).length() < 0.1;
  return connections.flatMap((c) => (c.kind !== 'revolute' || fixed.has(c.male) === fixed.has(c.female) || !along(c) ? [] : [fixed.has(c.male) ? c.female : c.male]));
}
