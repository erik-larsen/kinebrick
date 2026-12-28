// A linear actuator's screw.

import { Vector3 } from 'three';
import type { Joint, Screw } from '../mechanism.ts';
import type { Kinematics } from '../kinematics.ts';
import { axisOf, BodyRow, addPointVelocity, DRIVE_WEIGHT, type Equations } from './equations.ts';

export function screws(solver: Kinematics, eq: Equations) {
  const { n, add } = eq;
  // A linear actuator's screw: the piston goes one lead along its line for each turn of the input against
  // it. The line is the piston's own: one that leans in its housing (see housingLine in actuators.ts) leans
  // from the axis the input turns on, and a line carried round by the input, with the thread met at one point
  // off it, went round in a cone: the 42131's lift actuators, leaning 1.5 degrees, then went ever less for
  // each turn, and nothing at all half a turn on.
  //
  // The rod is put back on its thread as the loops are closed, as each step is true only to first order:
  // where the actuator itself swings as its rod goes out, the 42082's outriggers, turned 12 radians in steps of
  // 45 degrees, had their rods 0.014 LDU off, and turned 106 they ended 0.36 from where steps of 10 degrees
  // took them.
  //
  // And it takes play along its line, as a real rod has at the pins that hold its ends, where the rod's slide
  // closes a loop: play opens only at the joints that close loops, and a slide has none along its line. Two
  // actuators side by side, turned opposite ways by one row of gears, gain and lose a little on each other as
  // they swing (the 42100's two that tilt the bucket, 0.0004 radian of the input in 0.3): with nothing to give
  // along the rods, they tilted in their barrels a hundred times that, and stopped after 2.6 radians of the motor.
  for (const screw of solver.mech.screws ?? []) {
    const d = lineOf(solver, screw);
    const center = screw.center.clone().applyMatrix4(solver.poses[screw.piston]);
    const perRadian = screw.lead / (2 * Math.PI);
    const row = new BodyRow(n);
    for (let k = 0; k < 3; k++) {
      addPointVelocity(row, screw.input, center, k, d.getComponent(k));
      addPointVelocity(row, screw.piston, center, k, -d.getComponent(k));
      row.add(6 * screw.input + k, perRadian * d.getComponent(k));
      row.sub(6 * screw.piston + k, perRadian * d.getComponent(k));
    }
    const thread = threadOf(solver, screw);
    if (thread) add(row, eq.gaps ? offThread(solver, screw) : 0, 1, solver.inTree(thread.slide) ? 0 : 1);
    else add(row, null, DRIVE_WEIGHT);
  }
}

// Where a screw's turning and its rod's way out are counted: the joint its input turns on, in what the rod
// slides in, which way round that counts, and the rod's slide. Null where the input turns in something else.
interface Thread {
  turn: number;
  way: number;
  slide: number;
}

// Kept for each list of joints, as a model may be solved again with the same screws and other joints.
const threads = new WeakMap<Joint[], Map<Screw, Thread | null>>();

function threadOf(solver: Kinematics, screw: Screw): Thread | null {
  const { joints } = solver.mech;
  let found = threads.get(joints);
  if (!found) threads.set(joints, (found = new Map()));
  const known = found.get(screw);
  if (known !== undefined) return known;
  const mates = (body: number, kind: string) => joints.flatMap((j, i) => (j.kind === kind && (j.bodyA === body || j.bodyB === body) ? [{ i, other: j.bodyA === body ? j.bodyB : j.bodyA }] : []));
  let thread: Thread | null = null;
  for (const slide of mates(screw.piston, 'slide')) {
    const turn = mates(screw.input, 'revolute').find((t) => t.other === slide.other);
    if (!turn) continue;
    const j = joints[turn.i];
    thread = { turn: turn.i, way: (j.bodyB === screw.input ? 1 : -1) * Math.sign(axisOf(j.from, j.to).dot(screw.axis)), slide: slide.i };
    break;
  }
  found.set(screw, thread);
  return thread;
}

// The screw's line where the piston carries it now.
function lineOf(solver: Kinematics, screw: Screw): Vector3 {
  return screw.axis.clone().transformDirection(solver.poses[screw.piston]);
}

// How far the rod stands off its place on the thread, in LDU: how far it has gone along its line against
// the input, less a lead for each turn of the input since the model was built.
function offThread(solver: Kinematics, screw: Screw): number {
  const thread = threadOf(solver, screw);
  if (!thread) return 0;
  const [rod, input] = [screw.piston, screw.input].map((b) => screw.center.clone().applyMatrix4(solver.poses[b]));
  return rod.sub(input).dot(lineOf(solver, screw)) - (screw.lead / (2 * Math.PI)) * thread.way * solver.jointAngles[thread.turn];
}

// How far the rod whose slide is `joint` stands off its thread, either way: 0 for any other joint.
export function threadOpening(solver: Kinematics, joint: number): number {
  const screw = (solver.mech.screws ?? []).find((s) => threadOf(solver, s)?.slide === joint);
  return screw ? Math.abs(offThread(solver, screw)) : 0;
}
