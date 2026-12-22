// An arm's end caught between two walls (see Caught in mechanism.ts).

import { Vector3 } from 'three';
import type { Kinematics } from '../kinematics.ts';
import { BodyRow, addPointVelocity, type Equations } from './equations.ts';

export function caught(solver: Kinematics, eq: Equations) {
  const { n, add } = eq;
  // Across the walls, the arm's point goes as the walls do where it was built: as the mean of the two,
  // where they are of two bodies. Along the walls the arm slides. Its gap: how far it is from there
  // across the walls.
  for (const { arm, rods, at, across } of solver.mech.caught ?? []) {
    const point = at.clone().applyMatrix4(solver.poses[arm]);
    const wall = new Vector3();
    const way = new Vector3();
    for (const rod of rods) {
      wall.addScaledVector(at.clone().applyMatrix4(solver.poses[rod]), 0.5);
      way.add(across.clone().transformDirection(solver.poses[rod]));
    }
    way.normalize();
    const row = new BodyRow(n);
    for (let k = 0; k < 3; k++) {
      addPointVelocity(row, arm, point, k, way.getComponent(k));
      for (const rod of rods) addPointVelocity(row, rod, point, k, -way.getComponent(k) / 2);
    }
    add(row, wall.sub(point).dot(way));
  }
}
