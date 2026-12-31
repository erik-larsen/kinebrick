// Gears and which of them mesh: spur, worm, rack, crown and bevel meshes.

import { Matrix4, Vector3 } from 'three';
import type { Gear, Joint, Mechanism, Mesh, Screw } from '../mechanism.ts';
import { meshesByHand } from './byHand.ts';
import { ANGLE_TOLERANCE, AXIS_TOLERANCE, MIN_OVERLAP, type WorldCylinder } from './shared.ts';

// How far meshing gears' axles (or a gear and a rack's pitch line) may be from exactly their
// pitch radii apart, in LDU. Real teeth still engage a little closer or further, and models
// built by hand often have them so: an official model may put a gear 2 LDU into a rack.
export const MESH_TOLERANCE = 2;
// The same for a gear and a rack's pitch line. A rack's straight teeth engage over more than a
// gear's do, and official models set gears further from them: the 8859 Tractor's 24 tooth
// gear sits 4 LDU off its steering rack, the 8849 Tractor's 8 tooth gears 3 LDU into theirs.
const RACK_TOLERANCE = 4.5;
// How far a gear's axle may tip about the way a rack runs, from square to its teeth, and still
// mesh (radians): the 1972 Go-Kart's steering column meets its rack at 26 degrees.
const RACK_TILT = 0.55;
// A mesh the model has as built, in a model in use (see findMeshes' `built`): it lasts while the teeth are in
// each other, which is longer than a mesh is looked for in a file. Teeth are 5 LDU deep (a pitch radius is 1.25
// LDU for each tooth), so two gears part once their axles are that much farther apart than their pitch radii.
const TEETH_DEEP = 5;
// And how far aslant they may come to stand, in radians (5 degrees): the 42069's steering rack swings 2.3
// degrees on its links from one lock to the other, its gear in its teeth all the way.
const KEPT_ASLANT = 0.087;
// And how far past the last tooth of a rack a gear's middle may go, half a tooth: the 956's seats slide until
// their gears are 0.31 LDU past. The 8466's outer steering gears go 7.5 past, and are out of the rack.
const KEPT_PAST = 3.9;
// How far a bevel gear's cone tip may be from where its axle crosses the other gear's, in LDU.
// Teeth still overlap a tooth's depth (4 LDU, on the old 14 tooth bevel gear) apart: an
// official model sets one of a pair 20 LDU from where the axles cross, the other at 17.
const BEVEL_TOLERANCE = 3.5;
// How far apart the axes of two bevel gears may pass each other, in LDU, where square ones cross:
// a little over half the 4 LDU their teeth are deep. The 42114's two 12 tooth gears on its actuators'
// cross shafts pass 0.67 LDU beside the 20 tooth gears they turn; the 42078's two pass 2.05 beside
// theirs. That is how LEGO builds it, not a shaft drawn off its place (the booklet's steps 91 to 95, pages
// 310 and 311): the shaft runs in a connector that swings on two pins in the crane's arm, two holes (40 LDU) from the
// other gear's axle, and comes from a universal joint 100 LDU off, on a link of 60 LDU to one on the crane's
// base. Those lengths set its angle, 2.9 degrees off the arm's line. No other pair in the sets passes
// between 1 and 6 (tests/gears-aslant.test.ts names them all).
const BEVEL_APART = 2.5;
// How far a spur gear meshing with a crown gear may be from over its pitch circle, in LDU: the
// crown teeth stand in a band across its face (from 26 to 33 LDU out on the 24 tooth crown gear,
// round its 30 LDU pitch radius), and a spur gear over any of it engages (an official crane's
// boom drive has one 2 LDU out).
const CROWN_BAND = 3.5;
// A crown gear's teeth side by side with a spur gear's: how wide they are along its axle, and how
// far their middle lies behind the crown's pitch plane, where its centre is put, in LDU. Measured
// on the shapes of the 3650a, 3650b and 3650c: at the pitch radius the teeth run from 5 LDU one
// side of the gear's own middle to 5 the other, and the pitch plane is 3 LDU along from it. (The
// 8464's 8 tooth gear stands 7 LDU behind the pitch plane, with half its width in the teeth.)
const CROWN_TEETH = 10;
const CROWN_BEHIND = 3;
// How far a gear meshing with a crown gear may sit from its pitch radius above the crown's pitch
// plane, in LDU, either way.
const CROWN_DEPTH = 3.5;

export function findGears(cyls: WorldCylinder[], bodyOf: number[]): Gear[] {
  const gears: Gear[] = [];
  const takesRing = new Set(cyls.filter((c) => c.gender === 'F' && c.secs.some((s) => s.shape === 'K')).map((c) => c.part));
  for (const c of cyls) {
    const sec = c.secs[0];
    if (c.secs.length !== 1 || sec.shape !== 'G') continue;
    const center = c.start.clone().addScaledVector(c.dir, sec.length / 2);
    const width = sec.rack ? (sec.width ?? 0) : sec.length;
    gears.push({
      part: c.part,
      body: bodyOf[c.part],
      center,
      axis: c.dir.clone(),
      radius: sec.radius,
      width,
      teeth: sec.teeth ?? 0,
      // A ring's inward teeth mesh only with a gear inside it (see internalMesh), never side by side.
      spur: sec.spur !== false && !sec.rack && !sec.internal,
      bevel: sec.bevel ?? '',
      apex: sec.apex ?? 0,
      crown: sec.crown === '+' ? 1 : sec.crown === '-' ? -1 : 0,
      worm: sec.worm ?? 0,
      ...(sec.internal ? { internal: true } : {}),
      ...(takesRing.has(c.part) ? { clutch: true } : {}),
      face: c.face ?? null,
      length: sec.rack ? sec.length : 0,
    });
  }
  return gears;
}

// Whether gears now mesh that didn't, or no longer do, with each body moved by its pose (the
// 952 Tractor's harrow lowered onto its power take-off): if so, the mechanism wants working out
// afresh from where everything now is.
// `built`: see findMeshes.
export function meshesChanged(mech: Mechanism, poses: Matrix4[], built: Set<string> | null = null): boolean {
  return meshedOtherwise(mech, poses, built).length > 0;
}

// The meshes that have come or gone so, each as its two gears' parts, each with the parts of the other's body:
// read afresh, the gear moves against those otherwise than before. None where all that changed is that a rack left or
// reached one of two equal gears side by side on a shaft, and is on the other of them before and after: the shaft drives it
// as it did. (The teeth of a flat rack face its gear in every mesh, see rackMesh, so it is on the same side of both. A
// round rack may be on any side, and is read afresh.) As the 8845's rear arm was swung up, its steering rack went from the
// one 8 tooth gear on its shaft to the other, and read afresh for that, the arm stayed where it was let go.
export function meshedOtherwise(mech: Mechanism, poses: Matrix4[], built: Set<string> | null = null): [number, Set<number>][] {
  const moved = mech.gears.map((g) => {
    const pose = poses[g.body];
    return { ...g, center: g.center.clone().applyMatrix4(pose), axis: g.axis.clone().transformDirection(pose), face: g.face ? g.face.clone().transformDirection(pose) : null };
  });
  const key = (m: Mesh) => `${m.gearA} ${m.gearB} ${m.kind}`;
  const meshes = satelliteMeshesKept(findMeshes(moved, built), moved, mech.joints, mech.roles, mech.bodyOf);
  const now = new Set(meshes.map(key));
  const before = new Set(mech.meshes.map(key));
  const [come, gone] = [meshes.filter((m) => !before.has(key(m))), mech.meshes.filter((m) => !now.has(key(m)))];
  const onAnEqual = (m: Mesh, others: Mesh[]) => m.kind === 'rack' && !mech.gears[m.gearB].radius
    && others.some((o) => o.kind === 'rack' && o.gearB === m.gearB && equalOnShaft(mech.gears[m.gearA], mech.gears[o.gearA]));
  if (come.every((m) => onAnEqual(m, mech.meshes)) && gone.every((m) => onAnEqual(m, meshes))) return [];
  const other = [...come, ...gone];
  const partsOf = (gear: number) => new Set(mech.bodyOf.flatMap((body, part) => (body === mech.gears[gear].body ? [part] : [])));
  return other.flatMap((m): [number, Set<number>][] => [[mech.gears[m.gearA].part, partsOf(m.gearB)], [mech.gears[m.gearB].part, partsOf(m.gearA)]]);
}

// Whether two gears turn as one and drive a rack alike: on one body and one axis, of one size.
function equalOnShaft(a: Gear, b: Gear): boolean {
  const between = new Vector3().subVectors(b.center, a.center);
  return a.body === b.body && a.teeth === b.teeth && Math.abs(a.radius - b.radius) < 0.01
    && new Vector3().crossVectors(a.axis, b.axis).length() < 0.01 && new Vector3().crossVectors(between, a.axis).length() < 0.1;
}

// The meshes by their gears' parts, which every reading of a model has the same: each gear as its part and
// which of that part's gears it is.
export function meshNames(gears: Gear[], meshes: Mesh[]): Set<string> {
  const names = gears.map((g, i) => `${g.part}.${gears.slice(0, i).filter((o) => o.part === g.part).length}`);
  return new Set(meshes.map((m) => `${names[m.gearA]} ${names[m.gearB]} ${m.kind}`));
}

// Whether two gears that meshed as built still do, with their teeth in each other (see TEETH_DEEP).
function stillMesh(ga: Gear, gb: Gear, kind: Mesh['kind']): boolean {
  if (kind === 'rack') return rackMesh(ga, gb, true, true);
  if (kind === 'spur') return new Vector3().crossVectors(ga.axis, gb.axis).length() < KEPT_ASLANT && spurMesh(ga, gb, TEETH_DEEP);
  return false;
}

// Which gears mesh, by where each is (gears on one body never do). `built`, where a model in use is read
// afresh: the meshes it had (see meshNames), as built and as read last, which last while the teeth are in each
// other; no other is found so. Read by the measure for a file, the 42069's steering rack was out of mesh at its lock, 2.3 degrees
// aslant: let go there, its knob turned on and steered nothing.
export function findMeshes(gears: Gear[], built: Set<string> | null = null): Mesh[] {
  const meshes: Mesh[] = [];
  for (let a = 0; a < gears.length; a++) {
    for (let b = a + 1; b < gears.length; b++) {
      const ga = gears[a];
      const gb = gears[b];
      if (ga.body === gb.body) continue;
      const parallel = new Vector3().crossVectors(ga.axis, gb.axis).length() < 0.01;
      if (ga.face || gb.face) {
        if (gb.face && rackMesh(ga, gb)) meshes.push({ gearA: a, gearB: b, kind: 'rack' });
        if (ga.face && rackMesh(gb, ga)) meshes.push({ gearA: b, gearB: a, kind: 'rack' });
        continue;
      }
      if (ga.worm || gb.worm) {
        if (ga.worm && wormMesh(ga, gb)) meshes.push({ gearA: a, gearB: b, kind: 'worm' });
        if (gb.worm && wormMesh(gb, ga)) meshes.push({ gearA: b, gearB: a, kind: 'worm' });
        continue;
      }
      // A ring's inward teeth (a turntable base's) and a gear inside it: the ring is gearA.
      if (ga.internal || gb.internal) {
        if (parallel && ga.internal && internalMesh(ga, gb)) meshes.push({ gearA: a, gearB: b, kind: 'internal' });
        if (parallel && gb.internal && internalMesh(gb, ga)) meshes.push({ gearA: b, gearB: a, kind: 'internal' });
        continue;
      }
      if (parallel && spurMesh(ga, gb)) meshes.push({ gearA: a, gearB: b, kind: 'spur' });
      if (!parallel && bevelMesh(ga, gb)) meshes.push({ gearA: a, gearB: b, kind: 'bevel' });
      if (!parallel && crownMesh(ga, gb)) meshes.push({ gearA: a, gearB: b, kind: 'crown' });
      if (!parallel && crownMesh(gb, ga)) meshes.push({ gearA: b, gearB: a, kind: 'crown' });
    }
  }
  meshes.push(...meshesByHand(gears, meshes));
  const had = new Set<string>(); // the meshes of `built`, by the gears' numbers here
  if (built) {
    const found = new Set(meshes.map((m) => `${m.gearA} ${m.gearB} ${m.kind}`));
    const byName = new Map<string, number>();
    const count = new Map<number, number>();
    gears.forEach((g, i) => {
      const nth = count.get(g.part) ?? 0;
      count.set(g.part, nth + 1);
      byName.set(`${g.part}.${nth}`, i);
    });
    for (const name of built) {
      const [a, b, kind] = name.split(' ') as [string, string, Mesh['kind']];
      const [gearA, gearB] = [byName.get(a), byName.get(b)];
      if (gearA === undefined || gearB === undefined) continue;
      had.add(`${gearA} ${gearB} ${kind}`);
      if (found.has(`${gearA} ${gearB} ${kind}`)) continue;
      if (gears[gearA].body !== gears[gearB].body && stillMesh(gears[gearA], gears[gearB], kind)) meshes.push({ gearA, gearB, kind });
    }
  }
  // Racks lined up end to end on one body (two 1x4 racks on a plate) make one long row of
  // teeth: a gear meshing with one of them also meshes with the rest, though it isn't over
  // them yet, so it can roll from one to the next. (A row that `built` has lasts as its racks do, aslant too.)
  for (const mesh of meshes.slice()) {
    if (mesh.kind !== 'rack') continue;
    gears.forEach((other, r) => {
      if (!other.face || other.body !== gears[mesh.gearB].body) return;
      if (meshes.some((m) => m.gearA === mesh.gearA && m.gearB === r)) return;
      if (rackMesh(gears[mesh.gearA], other, false, had.has(`${mesh.gearA} ${r} rack`))) meshes.push({ gearA: mesh.gearA, gearB: r, kind: 'rack' });
    });
  }
  return meshes;
}

// A differential's satellites: each meshes with both side gears, so each closes a loop between
// them. The loops agree, but past the first one they say nothing new, and over a turn the solver
// finds the redundant ones in conflict and stops: the 65414c01's three satellites stopped the
// 42109's rear wheel at 0.083 rad with the casing held, and the 42124's at 0.358, where any one
// satellite alone turned it on without end (the worker's Task 5, 2026-11-25). So on a part whose role is
// `differential` (its casing), one satellite keeps both its meshes and each other keeps only its
// mesh with one side gear: it still turns as it should, carried by that one, and closes no loop.
// The side gears are two bodies turning in the casing on one line; the satellites, the bodies
// turning in the casing that mesh with both. Only a differential's: gears elsewhere keep every mesh.
export function satelliteMeshesKept(meshes: Mesh[], gears: Gear[], joints: Joint[], roles: string[], bodyOf: number[]): Mesh[] {
  const drop = new Set<Mesh>();
  const pair = (m: Mesh, a: number, b: number) => m.kind === 'bevel' && ((gears[m.gearA].body === a && gears[m.gearB].body === b) || (gears[m.gearA].body === b && gears[m.gearB].body === a));
  for (const d of findDifferentials(meshes, gears, joints, roles, bodyOf)) {
    for (const sat of d.satellites.slice(1)) for (const m of meshes) if (pair(m, sat, d.sides[1])) drop.add(m);
  }
  return drop.size ? meshes.filter((m) => !drop.has(m)) : meshes;
}

// A differential as the reading finds it (see satelliteMeshesKept): its casing's body (a part whose
// role is `differential`), its two side gears' bodies, turning in the casing on one line, and its
// satellites' (the planet gears'), the bodies turning in the casing that mesh with both. Found from
// every mesh, before satelliteMeshesKept drops the redundant ones. Kept on the mechanism
// (Mechanism.differentials), so that what a differential's planet gears are is the reading's word.
export interface Differential {
  casing: number;
  sides: [number, number];
  satellites: number[];
}

export function findDifferentials(meshes: Mesh[], gears: Gear[], joints: Joint[], roles: string[], bodyOf: number[]): Differential[] {
  const casings = new Set(bodyOf.filter((_, i) => roles[i] === 'differential'));
  const found: Differential[] = [];
  const bodyA = (m: Mesh) => gears[m.gearA].body;
  const bodyB = (m: Mesh) => gears[m.gearB].body;
  for (const casing of casings) {
    // The bodies turning in the casing, each with its axis there.
    const axis = new Map<number, Vector3>();
    for (const j of joints) {
      if (j.kind !== 'revolute' || (j.bodyA !== casing && j.bodyB !== casing)) continue;
      const other = j.bodyA === casing ? j.bodyB : j.bodyA;
      if (other !== casing && !axis.has(other)) axis.set(other, new Vector3().subVectors(j.to, j.from).normalize());
    }
    const inside = meshes.filter((m) => m.kind === 'bevel' && axis.has(bodyA(m)) && axis.has(bodyB(m)));
    const meshed = (a: number, b: number) => inside.some((m) => (bodyA(m) === a && bodyB(m) === b) || (bodyA(m) === b && bodyB(m) === a));
    const turning = [...axis.keys()].sort((a, b) => a - b);
    for (const [k, s1] of turning.entries()) {
      for (const s2 of turning.slice(k + 1)) {
        if (new Vector3().crossVectors(axis.get(s1)!, axis.get(s2)!).length() > 0.01) continue;
        const satellites = turning.filter((b) => b !== s1 && b !== s2 && meshed(b, s1) && meshed(b, s2));
        if (satellites.length) found.push({ casing, sides: [s1, s2], satellites });
      }
    }
  }
  return found;
}

// Spur gears on parallel axes mesh when their teeth are the same size, line up along the
// axis, and their axes are exactly their two pitch radii apart.
// `farther`: how much farther apart than their pitch radii they may be.
function spurMesh(ga: Gear, gb: Gear, farther = MESH_TOLERANCE): boolean {
  if (!ga.spur || !gb.spur) return false;
  if (Math.abs(ga.radius / ga.teeth - gb.radius / gb.teeth) > 0.01) return false; // different tooth sizes
  const offset = new Vector3().subVectors(gb.center, ga.center);
  const along = offset.dot(ga.axis);
  const across = offset.clone().addScaledVector(ga.axis, -along).length();
  // Along the axis, from ga's centre: each gear's teeth's middle.
  const middle = (g: Gear) => (g.crown ? -CROWN_BEHIND * g.crown * g.axis.dot(ga.axis) : 0);
  const width = (g: Gear) => (g.crown ? CROWN_TEETH : g.width);
  if ((width(ga) + width(gb)) / 2 - Math.abs(along + middle(gb) - middle(ga)) < MIN_OVERLAP) return false; // teeth don't face each other
  // Inclusive, with a hair to spare: the 8850's 24 and 8 tooth gears sit exactly 2 LDU short.
  const apart = across - (ga.radius + gb.radius);
  return apart >= -(MESH_TOLERANCE + 0.01) && apart <= farther + 0.01;
}

// A ring whose teeth face inward (a turntable base's, 24 teeth at a 30 LDU pitch radius) meshes
// with a spur gear inside it on a parallel axle when their teeth are the same size, the gear's
// middle lies within the ring's teeth along the axis (as for two spur gears), and their axes are
// the ring's pitch radius less the gear's apart (an 8 tooth gear 20 LDU out from the axis): the
// 8837's slewing gear, on a pin under the upper body, runs round its fixed base's ring.
function internalMesh(ring: Gear, gear: Gear): boolean {
  if (!ring.internal || gear.internal || !gear.spur) return false;
  if (Math.abs(ring.radius / ring.teeth - gear.radius / gear.teeth) > 0.01) return false; // different tooth sizes
  const offset = new Vector3().subVectors(gear.center, ring.center);
  const along = offset.dot(ring.axis);
  const across = offset.clone().addScaledVector(ring.axis, -along).length();
  if ((ring.width + gear.width) / 2 - Math.abs(along) < MIN_OVERLAP) return false; // teeth don't face each other
  return Math.abs(across - (ring.radius - gear.radius)) <= MESH_TOLERANCE + 0.01;
}

// A worm meshes with a spur gear of the same tooth size when their axes are at right angles,
// their two pitch radii apart where they pass closest (within MESH_TOLERANCE, as two spur gears
// may be: the 8856's hoist has its 16 tooth gear 2 LDU off its worm), and that closest point lies
// along the worm, and the gear's teeth come near enough to the worm's axis for its threads to
// reach them. Seen along the worm, the threads stand above the worm's core for as far either
// side of its axis as the core is round, and there they reach well into the gear's teeth (the
// 4716: core 7 LDU round, threads out to 12.7, the 24 tooth gear's tips 7.5 from the worm's
// axis, so at least 3 LDU of thread in its teeth, more than a tooth's height). So the gear's
// middle plane may lie as far from the worm's axis as half the gear's width and the core's
// radius: 11.75 LDU for the 4716 and a 24 tooth gear (the 42070's slewing worm, 5 LDU off it).
// The core is 1.2 modules below the pitch radius, as the 4716's shape has it.
function wormMesh(worm: Gear, gear: Gear): boolean {
  if (!gear.spur || gear.worm) return false;
  if (Math.abs(worm.axis.dot(gear.axis)) > 0.01) return false;
  if (Math.abs(worm.worm - 2 * Math.PI * (gear.radius / gear.teeth)) > 0.01) return false; // tooth size
  const closest = closestPoints(worm.center, worm.axis, gear.center, gear.axis);
  if (Math.abs(closest.distance - (worm.radius + gear.radius)) > MESH_TOLERANCE + 0.01) return false;
  const alongWorm = new Vector3().subVectors(closest.onA, worm.center).dot(worm.axis);
  const alongGear = new Vector3().subVectors(closest.onB, gear.center).dot(gear.axis);
  const core = worm.radius - 1.2 * (worm.worm / Math.PI);
  return Math.abs(alongWorm) <= worm.width / 2 && Math.abs(alongGear) <= gear.width / 2 + core;
}

// A worm lying along a rack (the 1L worm on the 1 x 14 rack with bottom beam, as a lead screw):
// the rack goes one lead along the worm's axis for each turn of the worm, as a linear
// actuator's piston does on its screw, so it's read as a screw between their bodies. They mesh
// when the worm's axis runs along the rack, its pitch radius from the rack's pitch line on the
// side the teeth face, within the rack's length, and their teeth are the same size.
export function wormRacks(gears: Gear[]): Screw[] {
  const screws: Screw[] = [];
  for (const worm of gears) {
    if (!worm.worm) continue;
    for (const rack of gears) {
      if (!rack.face || rack.body === worm.body) continue;
      if (Math.abs(worm.worm - rack.length / rack.teeth) > 0.25) continue;
      if (Math.abs(Math.abs(worm.axis.dot(rack.axis)) - 1) > 0.0001) continue;
      const offset = new Vector3().subVectors(worm.center, rack.center);
      const along = offset.dot(rack.axis);
      if (Math.abs(along) > rack.length / 2) continue;
      const across = offset.addScaledVector(rack.axis, -along);
      if (Math.abs(across.dot(rack.face) - worm.radius) > MESH_TOLERANCE || across.addScaledVector(rack.face, -across.dot(rack.face)).length() > MESH_TOLERANCE) continue;
      screws.push({ input: worm.body, piston: rack.body, center: worm.center.clone(), axis: worm.axis.clone(), lead: worm.worm });
    }
  }
  return screws;
}

// A spur gear meshes with a rack of the same tooth size when its axis lies across the rack (at
// right angles to the way the rack runs, and to the way its teeth face or tipped from that by
// up to RACK_TILT, as a go-kart's slanted steering column meets its rack; a round rack's teeth
// face every way), its pitch circle touches the rack's pitch line, on the side its teeth face,
// within the rack's length (unless `within` is false), and their teeth overlap across their
// widths.
export function rackMesh(gear: Gear, rack: Gear, within = true, still = false): boolean {
  // A bevel gear's teeth mesh a rack too, where its pitch circle reaches the rack's pitch line:
  // the 8854 Power Crane's 14 tooth bevel gear (4143) on its boom's 2428 rack, the only such
  // place in the sets (decision 545).
  if (!(gear.spur || gear.bevel) || gear.worm || gear.face) return false;
  const face = rack.face!;
  // Tooth size: the distance between teeth along the pitch line.
  if (Math.abs((2 * Math.PI * gear.radius) / gear.teeth - rack.length / rack.teeth) > 0.25) return false;
  if (Math.abs(gear.axis.dot(rack.axis)) > (still ? KEPT_ASLANT : 0.01)) return false;
  const offset = new Vector3().subVectors(gear.center, rack.center);
  if (within && Math.abs(offset.dot(rack.axis)) > rack.length / 2 + (still ? KEPT_PAST : 0)) return false;
  // From the pitch line (a round rack's axis) to the gear's axis, in the gear's own plane.
  const apart = offset.clone().addScaledVector(rack.axis, -offset.dot(rack.axis)).addScaledVector(gear.axis, -offset.dot(gear.axis));
  if (!rack.radius && apart.dot(face) < Math.cos(RACK_TILT) * apart.length()) return false;
  // A gear on a tipped axle reaches the rack with the edge of its teeth, half its width out along
  // the axle, so nearer by that times the sine of the tip (the 8840's steering column, tipped 20
  // degrees, its 16 tooth gear 4.8 LDU off the rack's line, the edge 1.6 nearer).
  const edge = rack.radius ? 0 : (gear.width / 2) * Math.abs(gear.axis.dot(face));
  if (Math.abs(apart.length() - rack.radius - gear.radius) > RACK_TOLERANCE + edge) return false;
  return (gear.width + rack.width) / 2 - Math.abs(offset.dot(gear.axis)) >= MIN_OVERLAP;
}

// The closest points of two lines (each a point and a unit direction), and how far apart they are.
export function closestPoints(pa: Vector3, da: Vector3, pb: Vector3, db: Vector3): { onA: Vector3; onB: Vector3; distance: number } {
  const w = new Vector3().subVectors(pa, pb);
  const b = da.dot(db);
  const d = da.dot(w);
  const e = db.dot(w);
  const denominator = 1 - b * b;
  const s = denominator > 1e-9 ? (b * e - d) / denominator : 0;
  const t = denominator > 1e-9 ? (e - b * d) / denominator : e;
  const onA = pa.clone().addScaledVector(da, s);
  const onB = pb.clone().addScaledVector(db, t);
  return { onA, onB, distance: onA.distanceTo(onB) };
}

// A crown gear meshes with a spur gear (or a bevel gear, as the old differential's crown wheel's
// pinion is) of the same tooth size whose axle crosses its own at right angles, the spur gear's middle over its band of teeth (a pitch radius out from the
// crown gear's axis, within CROWN_BAND), and its pitch circle touching the crown gear's pitch
// plane on the side its teeth face.
function crownMesh(crown: Gear, gear: Gear): boolean {
  if (!crown.crown || !(gear.spur || gear.bevel) || gear.crown || gear.worm || gear.face) return false;
  if (Math.abs(crown.radius / crown.teeth - gear.radius / gear.teeth) > 0.01) return false;
  if (Math.abs(crown.axis.dot(gear.axis)) > 0.01) return false;
  const offset = new Vector3().subVectors(gear.center, crown.center);
  const along = offset.dot(crown.axis);
  const out = offset.clone().addScaledVector(crown.axis, -along);
  // The gear's face, across its width, must lie over the band by MIN_OVERLAP: a gear may sit
  // a little outside it with its face still over the teeth (the 8825's and 8844's, 35 and 34 LDU
  // out on the 24 tooth crown gear).
  const over = Math.min(out.length() + gear.width / 2, crown.radius + CROWN_BAND) - Math.max(out.length() - gear.width / 2, crown.radius - CROWN_BAND);
  if (over < MIN_OVERLAP) return false;
  if (Math.abs(out.normalize().dot(gear.axis)) < 0.99) return false; // the gear's axle points at the crown gear's
  // A bevel gear's teeth slope back along its cone, engaging over its depth: the 8850 Rally Support
  // Truck's 14 tooth pinion sits 15 LDU from its crown wheel's pitch plane, its pitch radius 17.5.
  // A crown gear's teeth stand proud of its face, so a gear may sit a little into them (the
  // 8854's 8 tooth, 7 LDU from the pitch plane for 10): the crown's own depth tolerance.
  return Math.abs(along - crown.crown * gear.radius) <= CROWN_DEPTH;
}

// Bevel gears on axes crossing at right angles mesh when the tips of their bevel cones meet where
// the axes cross (to within BEVEL_TOLERANCE). Two 45 degree cones also touch all along
// a line when their tips are either side of the crossing, as far from it as each other; gears with
// teeth of the same size mesh there if their pitch circles meet on that line. (An official
// model's differential has a 28 tooth ring whose tip is 10 LDU one side of the crossing, and the
// 20 tooth gear it meshes with has its tip 10 LDU the other side.)
function bevelMesh(ga: Gear, gb: Gear): boolean {
  if (!ga.bevel || !gb.bevel) return false;
  const crossing = axesCrossing(ga.center, ga.axis, gb.center, gb.axis, BEVEL_APART);
  if (!crossing) return false;
  if (Math.abs(ga.radius / ga.teeth - gb.radius / gb.teeth) > 0.01) return false; // different tooth sizes (a knob wheel's knobs and a bevel gear's teeth)
  // LEGO's bevel gears mesh only at right angles: two 12 tooth gears whose tips meet on axes 53
  // degrees apart (the 42114's) would turn each other at another rate than they turn a third.
  if (Math.abs(ga.axis.dot(gb.axis)) > ANGLE_TOLERANCE) return false; // not at right angles
  if (coneTipAt(ga, crossing) && coneTipAt(gb, crossing)) return true;
  // Where a gear's pitch circle is on the line along which its cone touches the other's: as far
  // from its tip along its own axis as along the other's.
  const pitchPoint = (cone: Cone, other: Cone, radius: number) => cone.tip.clone().addScaledVector(cone.out, radius).addScaledVector(other.out, radius);
  return cones(ga).some((a) => cones(gb).some((b) => pitchPoint(a, b, ga.radius).distanceTo(pitchPoint(b, a, gb.radius)) < BEVEL_TOLERANCE));
}

// A bevel cone: its tip, and the way it opens from there towards the teeth.
interface Cone {
  tip: Vector3;
  out: Vector3;
}

// A gear's bevel cones (two for a double bevel gear).
function cones(g: Gear): Cone[] {
  const sides = g.bevel === 'both' ? [1, -1] : g.bevel === '+' ? [1] : [-1];
  return sides.map((side) => ({ tip: g.center.clone().addScaledVector(g.axis, side * g.apex), out: g.axis.clone().multiplyScalar(-side) }));
}

// Whether one of a gear's bevel cones has its tip at `point`.
function coneTipAt(g: Gear, point: Vector3): boolean {
  return cones(g).some((cone) => cone.tip.distanceTo(point) < BEVEL_TOLERANCE);
}

// Where two axes cross: the midpoint of their closest approach, or null if they're parallel
// or pass more than `apart` from each other.
export function axesCrossing(pa: Vector3, da: Vector3, pb: Vector3, db: Vector3, apart = AXIS_TOLERANCE): Vector3 | null {
  const n = new Vector3().crossVectors(da, db);
  const nn = n.lengthSq();
  if (nn < 1e-6) return null;
  const w = new Vector3().subVectors(pb, pa);
  if (Math.abs(w.dot(n)) / Math.sqrt(nn) > apart) return null;
  // Closest points pa + s·da and pb + t·db.
  const s = new Vector3().crossVectors(w, db).dot(n) / nn;
  const t = new Vector3().crossVectors(w, da).dot(n) / nn;
  const onA = pa.clone().addScaledVector(da, s);
  const onB = pb.clone().addScaledVector(db, t);
  return onA.add(onB).multiplyScalar(0.5);
}
