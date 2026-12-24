// A linear actuator's screw.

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
    add(row, 0, DRIVE_WEIGHT);
  }
}
