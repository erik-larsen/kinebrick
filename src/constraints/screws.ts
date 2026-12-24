// A linear actuator's screw.

import { Vector3 } from 'three';
import type { Screw } from '../mechanism.ts';
import type { Kinematics } from '../kinematics.ts';
import { BodyRow, addPointVelocity, DRIVE_WEIGHT, type Equations } from './equations.ts';

export function screws(solver: Kinematics, eq: Equations) {
  const { n, add } = eq;
  // A linear actuator's screw: the piston goes one lead along its line for each turn of the input against
  // it. The line is the piston's own: one that leans in its housing (see housingLine in actuators.ts) leans
  // from the axis the input turns on, and a line carried round by the input, with the thread met at one point
  // off it, went round in a cone: the 42131's lift actuators, leaning 1.5 degrees, then went ever less for
  // each turn, and nothing at all half a turn on.
  for (const screw of solver.mech.screws ?? []) {
    const pose = solver.poses[screw.piston];
    const d = screw.axis.clone().transformDirection(pose);
    const center = screw.center.clone().applyMatrix4(pose);
    const perRadian = screw.lead / (2 * Math.PI);
    const row = new BodyRow(n);
    for (let k = 0; k < 3; k++) {
      addPointVelocity(row, screw.input, center, k, d.getComponent(k));
      addPointVelocity(row, screw.piston, center, k, -d.getComponent(k));
      row.add(6 * screw.input + k, perRadian * d.getComponent(k));
      row.sub(6 * screw.piston + k, perRadian * d.getComponent(k));
    }
    add(row, eq.gaps ? offPlace(solver, screw, d, center) : 0, DRIVE_WEIGHT);
  }
}

// How far the piston stands off its place on the thread, in LDU: how far it has gone along `d` against the
// input, less a lead for each turn of the input since the model was built. Closed with the loops (see
// closeLoops), as each step is true only to first order: where the actuator itself swings as its rod goes
// out, the 42082's outriggers, turned 12 radians in steps of 45 degrees, had their rods 0.014 LDU off, and turned
// 106 they ended 0.36 from where steps of 10 degrees took them. Only where the input turns in what the piston
// slides in: there the turn is counted past half a turn.
function offPlace(solver: Kinematics, screw: Screw, d: Vector3, center: Vector3): number {
  const { joints } = solver.mech;
  const mates = (body: number, kind: string) => joints.flatMap((j, i) => (j.kind === kind && (j.bodyA === body || j.bodyB === body) ? [{ i, other: j.bodyA === body ? j.bodyB : j.bodyA }] : []));
  const slides = mates(screw.piston, 'slide');
  const turn = mates(screw.input, 'revolute').find((t) => slides.some((s) => s.other === t.other));
  if (!turn) return 0;
  const j = joints[turn.i];
  const axis = j.to.clone().sub(j.from).transformDirection(solver.poses[j.bodyA]);
  const turned = (j.bodyB === screw.input ? 1 : -1) * Math.sign(axis.dot(d)) * solver.jointAngles[turn.i];
  const gone = center.clone().sub(screw.center.clone().applyMatrix4(solver.poses[screw.input])).dot(d);
  return gone - (screw.lead / (2 * Math.PI)) * turned;
}
