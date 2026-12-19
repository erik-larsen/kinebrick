// Racks guided along their length past their gear.

import { Vector3 } from 'three';
import { Kinematics, nullSpace } from '../kinematics.ts';
import type { Connection, Mechanism } from '../mechanism.ts';
import { findGears, rackMesh } from './gears.ts';
import { findLooseParts, type WorldCylinder } from './shared.ts';

// Racks that need guiding: a rack that can still move with its gear held still, held by
// nothing that sets its path but the gear (a steering rack on tie rods, which in the real
// model slides in a channel of bricks). A rack whose linkage sets its path already (a tie bar
// fixed to the tops of two turntables) needs no guide, and a straight one would jam it.
// Returns the rack parts to guide.
export function racksToGuide(mech: Mechanism): Set<number> {
  const guide = new Set<number>();
  const kin = new Kinematics(mech);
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
  for (const { part } of asked) {
    const link = kin.parentLink(gearOf(part));
    if (link && kin.jointMotion(link.joint, false) === null) found.add(part);
  }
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
