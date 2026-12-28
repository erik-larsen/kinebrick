// Meshing gears: spur, bevel, crown and worm gears, and a gear on a rack.

import { Vector3 } from 'three';
import { axesCrossing, closestPoints, type Gear, type Mesh } from '../mechanism.ts';
import type { Kinematics } from '../kinematics.ts';
import { BodyRow, addPointVelocity, axisOf, DRIVE_WEIGHT, type Equations } from './equations.ts';

export function gears(solver: Kinematics, eq: Equations) {
  const { n, add, gaps, racks } = eq;
  // Meshing gears: where their teeth touch (the pitch point), both gears' teeth move at the
  // same speed across the mesh. (Moving the other ways would pull the teeth apart, which the
  // joints already prevent.) A rack has its own gap: how far it has gone short of what its gear
  // has turned (see rackSlip).
  solver.mech.meshes.forEach((mesh, k) => {
    // A stepper's pawl touches its wheel only while it pushes it: while its pawl is held (see
    // Kinematics.pawlMeshes and src/steps.ts).
    const pawl = solver.pawlMeshes.get(k);
    if (pawl !== undefined && !solver.stepHeld.has(pawl)) return;
    const contact = meshContact(solver, mesh);
    if (!contact) return;
    const { a, b, pitchPoint, across } = contact;
    const row = new BodyRow(n);
    for (let k = 0; k < 3; k++) {
      const ra = new BodyRow(n);
      const rb = new BodyRow(n);
      addPointVelocity(ra, a.body, pitchPoint, k, 1);
      addPointVelocity(rb, b.body, pitchPoint, k, -1);
      // Over the places either has (elsewhere both are 0, and so is what would be added).
      const places = new Set([...ra.entries(), ...rb.entries()].map(([i]) => i));
      for (const i of [...places].sort((x, y) => x - y)) row.add(i, across.getComponent(k) * (ra.get(i) + rb.get(i)));
    }
    if (mesh.kind === 'rack') racks?.add(row);
    add(row, gaps && mesh.kind === 'rack' ? -rackSlip(solver, contact) : mesh.kind === 'rack' ? 0 : null, DRIVE_WEIGHT);
    // A rack kept on its gear by its mesh alone (see Mechanism.racksOnGear): at the pitch point it moves
    // neither towards the gear's axle nor away from it, whatever else it does. Its gap: how much nearer
    // the axle than as built the rack's pitch line is.
    if (mesh.kind === 'rack' && contact.toward && solver.mech.racksOnGear?.includes(b.part)) {
      const keep = new BodyRow(n);
      for (let k = 0; k < 3; k++) {
        addPointVelocity(keep, b.body, pitchPoint, k, contact.toward.getComponent(k));
        addPointVelocity(keep, a.body, pitchPoint, k, -contact.toward.getComponent(k));
      }
      add(keep, gaps ? rackOffset(solver, contact) - (builtOffset(solver, mesh) ?? 0) : 0);
    }
  });
}

// How far the rack's pitch line is from the gear's axle, towards the rack: along the rack mesh's
// `toward`, from the rack's middle to the gear's.
function rackOffset(solver: Kinematics, contact: { a: Gear; b: Gear; toward?: Vector3 }): number {
  const { a, b, toward } = contact;
  if (!toward) return 0;
  const ca = a.center.clone().applyMatrix4(solver.poses[a.body]);
  const cb = b.center.clone().applyMatrix4(solver.poses[b.body]);
  return new Vector3().subVectors(ca, cb).dot(toward);
}

// rackOffset as built (every pose the identity), for each rack mesh, kept once worked out.
const built = new WeakMap<Mesh, number | null>();
function builtOffset(solver: Kinematics, mesh: Mesh): number | null {
  if (built.has(mesh)) return built.get(mesh)!;
  const a = solver.mech.gears[mesh.gearA];
  const b = solver.mech.gears[mesh.gearB];
  const toward = builtToward(a, b);
  const value = toward && new Vector3().subVectors(a.center, b.center).dot(toward);
  built.set(mesh, value);
  return value;
}

// A rack contact's `toward` as built: square to the gear's axle, towards the gear. Null if there is none.
function builtToward(a: Gear, b: Gear): Vector3 | null {
  const out = new Vector3().subVectors(a.center, b.center);
  const face = b.radius || !b.face ? out.addScaledVector(b.axis, -out.dot(b.axis)) : b.face.clone();
  const toward = face.addScaledVector(a.axis, -face.dot(a.axis)).normalize();
  return toward.lengthSq() > 0.5 ? toward : null;
}

type Contact = { a: Gear; b: Gear; pitchPoint: Vector3; across: Vector3; toward?: Vector3 };

// Where two meshing gears' teeth touch now (the pitch point), and the direction their teeth
// move there. Recomputed from where the gears are, since in a differential the gears'
// axles themselves go round.
export function meshContact(solver: Kinematics, mesh: Mesh): { a: Gear; b: Gear; pitchPoint: Vector3; across: Vector3; toward?: Vector3 } | null {
  const a = solver.mech.gears[mesh.gearA];
  const b = solver.mech.gears[mesh.gearB];
  const axisA = a.axis.clone().transformDirection(solver.poses[a.body]);
  const axisB = b.axis.clone().transformDirection(solver.poses[b.body]);
  // With the centres option, each gear's centre is taken on the axis of the joint it turns on
  // (see Kinematics.onAxis), for every kind of mesh.
  const ca = solver.onAxis(a.body, a.center.clone().applyMatrix4(solver.poses[a.body]), axisA);
  const cb = solver.onAxis(b.body, b.center.clone().applyMatrix4(solver.poses[b.body]), axisB);
  if (mesh.kind === 'worm') {
    // a is the worm. Where it meets the gear: from the worm's axis towards the gear's, out
    // by the worm's pitch radius. There the worm's thread surface and the gear's tooth must
    // move together across that surface. The thread is a helix leaning at the lead angle λ
    // (tan λ = lead ÷ circumference), so the surface faces mostly along the worm's axis,
    // tipped by λ towards the way the worm's surface moves: as the worm turns once, the gear's
    // tooth is pushed one lead along. Where the gear is built further from the worm than
    // their two pitch radii (more than 0.5 LDU; the 8856's hoist, 2 LDU), the point is on the gear's own
    // pitch circle, so that the gear still goes one tooth for each turn of the worm.
    const closest = closestPoints(ca, axisA, cb, axisB);
    const out = new Vector3().subVectors(closest.onB, closest.onA).normalize();
    const between = closest.onA.distanceTo(closest.onB) - b.radius;
    const reach = between > a.radius + 0.5 ? between : a.radius;
    const pitchPoint = closest.onA.clone().addScaledVector(out, reach);
    const surface = new Vector3().crossVectors(axisA, out); // how the worm's surface moves there
    const lean = Math.atan(a.worm / (2 * Math.PI * reach));
    const across = axisA.clone().multiplyScalar(Math.cos(lean)).addScaledVector(surface, -Math.sin(lean));
    return { a, b, pitchPoint, across };
  }
  if (mesh.kind === 'rack') {
    // b is the rack. Where the gear's pitch circle touches the rack's pitch line, the gear's
    // teeth and the rack move at the same speed along the rack. That's towards the rack's
    // teeth, in the gear's plane (a slanted gear's axle tips from square to them; see rackMesh),
    // or for a round rack, whose teeth face every way, towards the gear from the rack's axis.
    const face = b.radius ? new Vector3().subVectors(ca, cb).addScaledVector(axisB, -new Vector3().subVectors(ca, cb).dot(axisB)) : b.face!.clone().transformDirection(solver.poses[b.body]);
    const toward = face.addScaledVector(axisA, -face.dot(axisA)).normalize();
    const pitchPoint = ca.clone().addScaledVector(toward, -a.radius);
    return { a, b, pitchPoint, across: axisB, toward };
  }
  if (mesh.kind === 'crown') {
    // a is the crown gear. Where the spur gear's pitch circle touches the crown gear's pitch
    // plane, both gears' teeth move at the same speed round the crown gear's axis. Their teeth
    // mesh one for one wherever the spur gear sits along the crown's radius (its teeth run
    // radially), so the crown's are taken at its pitch radius, in line with the spur gear (out
    // along the spur gear's axis, which doesn't change how fast the spur gear's teeth move):
    // their speeds come out in the ratio of their tooth counts, as built (a helicopter's spur
    // gear sits 2 LDU in from it) or not.
    const toward = axisA.clone().multiplyScalar(-a.crown);
    const touch = cb.clone().addScaledVector(toward, b.radius);
    const height = new Vector3().subVectors(touch, ca).dot(axisA);
    const out = new Vector3().subVectors(touch, ca).addScaledVector(axisA, -height).normalize();
    // Where the spur gear's axle doesn't point at the crown gear's, its teeth's speed is only partly
    // round the crown's axis, by the cosine of the angle between: the crown's is taken as much nearer
    // its axis, so that the ratio stays the teeth's (the 8825's tail rotor, joined by hand).
    const pitchPoint = ca.clone().addScaledVector(axisA, height).addScaledVector(out, a.radius * Math.abs(out.dot(axisB)));
    const across = new Vector3().crossVectors(axisA, out).normalize();
    return { a, b, pitchPoint, across };
  }
  if (mesh.kind === 'internal') {
    // a is the ring, its teeth facing inward; b the gear inside it. Their teeth touch beyond the
    // gear, on the line from the ring's centre through the gear's, at the ring's pitch radius:
    // equal speeds there turn both the same way, the gear R/r times as fast as the ring
    // (decision 685; between the centres, as for spur gears, they would turn opposite ways).
    // The line taken in the ring's plane: a gear off the ring's middle plane (the 8837's p51, 6 LDU
    // along the axis) put the point nearer the axis than R, and the ratio 10% out.
    const out = new Vector3().subVectors(cb, ca);
    out.addScaledVector(axisA, -out.dot(axisA)).normalize();
    const pitchPoint = ca.clone().addScaledVector(out, a.radius);
    const across = new Vector3().crossVectors(axisA, out).normalize();
    return { a, b, pitchPoint, across };
  }
  if (mesh.kind === 'spur') {
    // On the line between the centres, split in the ratio of the pitch radii.
    const pitchPoint = ca.clone().lerp(cb, a.radius / (a.radius + b.radius));
    const across = new Vector3().crossVectors(axisA, new Vector3().subVectors(cb, ca)).normalize();
    return { a, b, pitchPoint, across };
  }
  // Bevel: from where the axes cross, out towards each gear in the ratio of the *other*
  // gear's teeth, so that each gear's teeth move at (its turning speed) x (its tooth count)
  // there, which makes the speeds come out in the ratio of the tooth counts.
  // The mesh was found with the axes no further apart than a tolerance, but a pair built right at
  // it may drift a hair past it as it turns (the 8859 Tractor's differential, its half shafts'
  // bevels half an LDU off the spider's axis: after one step, the spider lost both its meshes,
  // and the engine stopped as the tractor rolled on). So a mesh found keeps its crossing: the
  // middle of the shortest line between the axes, unless they've come into line.
  let crossing = axesCrossing(ca, axisA, cb, axisB);
  if (!crossing) {
    if (new Vector3().crossVectors(axisA, axisB).lengthSq() < 1e-6) return null;
    const { onA, onB } = closestPoints(ca, axisA, cb, axisB);
    crossing = onA.add(onB).multiplyScalar(0.5);
  }
  const towardA = new Vector3().subVectors(ca, crossing).normalize();
  const towardB = new Vector3().subVectors(cb, crossing).normalize();
  const pitchPoint = crossing.clone().addScaledVector(towardA, b.teeth).addScaledVector(towardB, a.teeth);
  const across = new Vector3().crossVectors(towardA, towardB).normalize();
  return { a, b, pitchPoint, across };
}

// How far a rack's gear has slipped along it since the start, in LDU: how far the gear's teeth
// have gone along the rack less how far the rack has gone. A gear mesh is a rule about speeds, and
// each step only keeps to it at the step's start, so a rack the tree reaches through a linkage (a
// steering rack on its tie rods) would slip a little every step, and nothing would undo it: the
// 8808's front wheels, steered 2 radians in steps of 12 degrees, ended 0.16 LDU from where small
// steps take them. A rack that slides in what its gear turns in is read from the two joints (see
// slidSlip), one that swings from where the two are (see rolledSlip).
// Racks that slide on one gear (the 856 Bulldozer's bucket has two, both in a linkage) can't each be
// kept exactly in step: the model's rounded-off positions leave them a hair apart, and taking up the
// slip of each would wrench the linkage until it couldn't move at all. The slip they share is taken
// up, as a turn of the gear: without that, the 856's bucket ended 3.4 LDU off in steps of 18 degrees.
function rackSlip(solver: Kinematics, contact: Contact): number {
  const { a, b } = contact;
  if (solver.mech.racksOnGear?.includes(b.part)) return rolledSlip(solver, contact);
  const own = slidSlip(solver, contact);
  if (!own) return rolledSlip(solver, contact);
  // The slip of each rack that slides on this gear, as a turn of the gear.
  const turns = new Map<number, number>([[b.body, own.slip / own.teeth]]);
  for (const m of solver.mech.meshes) {
    const rack = solver.mech.gears[m.gearB].body;
    if (m.kind !== 'rack' || solver.mech.gears[m.gearA].body !== a.body || turns.has(rack)) continue;
    const other = meshContact(solver, m);
    const s = other && slidSlip(solver, other);
    if (s) turns.set(rack, s.slip / s.teeth);
  }
  return (own.teeth * [...turns.values()].reduce((x, y) => x + y, 0)) / turns.size;
}

// The slip of a rack that slides in what its gear turns in, and how far the gear's teeth go along
// it for a radian of the gear; null for a rack that doesn't.
function slidSlip(solver: Kinematics, contact: Contact): { slip: number; teeth: number } | null {
  const { a, b, pitchPoint, across } = contact;
  const link = solver.parentLink(a.body);
  if (!link) return null;
  const mount = link.parent;
  const slide = solver.mech.joints.findIndex((j) => j.kind === 'slide' && ((j.bodyA === mount && j.bodyB === b.body) || (j.bodyA === b.body && j.bodyB === mount)));
  if (slide < 0) return null;
  // Turning the joint by 1 moves the gear's teeth, at the pitch point, by d × (pitch point - c).
  const turn = solver.mech.joints[link.joint];
  const way = turn.bodyB === a.body ? 1 : -1;
  const d = axisOf(turn.from, turn.to).transformDirection(solver.poses[turn.bodyA]);
  const c = turn.from.clone().applyMatrix4(solver.poses[turn.bodyA]);
  const teeth = way * new Vector3().crossVectors(d, new Vector3().subVectors(pitchPoint, c)).dot(across);
  const s = solver.mech.joints[slide];
  const along = axisOf(s.from, s.to).transformDirection(solver.poses[s.bodyA]).dot(across);
  const slid = (s.bodyB === b.body ? 1 : -1) * solver.slideOffset(slide) * along;
  return { slip: solver.jointAngles[link.joint] * teeth - slid, teeth };
}

// The slip of a rack that swings as it goes (a steering rack on its two arms, or one kept on its gear
// by its mesh alone, see Mechanism.racksOnGear): how far the gear's middle has gone along the rack,
// less how far its turn takes it, read as the turn, in the gear's own frame, of the way to the rack.
// That is known to a whole turn of the gear only: a step's slip is far less than half of one.
function rolledSlip(solver: Kinematics, contact: Contact): number {
  const { a, b, toward } = contact;
  const built = builtToward(a, b);
  if (!toward || !built) return 0;
  const gone = a.center.clone().applyMatrix4(solver.poses[a.body]).applyMatrix4(solver.poses[b.body].clone().invert()).sub(a.center).dot(b.axis);
  const now = toward.clone().transformDirection(solver.poses[a.body].clone().invert());
  // The way to the rack turns one way in the gear's frame as the gear turns the other.
  const turned = -Math.atan2(new Vector3().crossVectors(built, now).dot(a.axis), built.dot(now));
  const teeth = -a.radius * new Vector3().crossVectors(a.axis, built).dot(b.axis);
  const round = 2 * Math.PI * a.radius;
  const slip = gone + turned * teeth;
  return slip - round * Math.round(slip / round);
}
