// An arm's end caught between two walls of another body (see Caught in mechanism.ts).

import type { Kinematics } from '../kinematics.ts';
import { BodyRow, addPointVelocity, type Equations } from './equations.ts';

export function caught(solver: Kinematics, eq: Equations) {
  const { n, add } = eq;
  // Across the walls, the arm's point and the point of the other body it was built at go alike. Along
  // the walls the arm slides. Its gap: how far the two points are apart across the walls.
  for (const { arm, rod, at, across } of solver.mech.caught ?? []) {
    const point = at.clone().applyMatrix4(solver.poses[arm]);
    const wall = at.clone().applyMatrix4(solver.poses[rod]);
    const way = across.clone().transformDirection(solver.poses[rod]);
    const row = new BodyRow(n);
    for (let k = 0; k < 3; k++) {
      addPointVelocity(row, arm, point, k, way.getComponent(k));
      addPointVelocity(row, rod, point, k, -way.getComponent(k));
    }
    add(row, wall.sub(point).dot(way));
  }
}
