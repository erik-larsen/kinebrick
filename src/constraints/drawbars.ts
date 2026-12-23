// Two train cars' magnets, whose holders both swing (see drawbarsOf in track.ts).

import type { Kinematics } from '../kinematics.ts';
import { BodyRow, UP, addPointVelocity, type Equations } from './equations.ts';
import { Vector3 } from 'three';

export function drawbars(solver: Kinematics, eq: Equations) {
  const { n, add } = eq;
  // The pull between the cars runs along the straight line between the two holders' hinges, so the
  // point where the magnets meet lies on it, seen from above. That leaves nothing to fold, and the
  // cars hang together as on a drawbar hinged at both ends. The gap: how far the point lies off it.
  for (const { joint, hinges } of solver.drawbars) {
    const { bodyA, bodyB, from } = solver.mech.joints[joint];
    const [a, b] = [bodyA, bodyB].map((body, k) => solver.mech.joints[hinges[k]].from.clone().applyMatrix4(solver.poses[body]));
    const meet = from.clone().applyMatrix4(solver.poses[bodyA]);
    const line = b.clone().sub(a).setY(0);
    const length = line.length();
    if (length < 1) continue;
    line.divideScalar(length);
    const across = new Vector3().crossVectors(UP, line);
    const out = meet.clone().sub(a);
    const along = out.dot(line) / length;
    const row = new BodyRow(n);
    for (let k = 0; k < 3; k++) {
      const w = across.getComponent(k);
      if (w === 0) continue;
      addPointVelocity(row, bodyA, meet, k, w);
      addPointVelocity(row, bodyA, a, k, -w * (1 - along));
      addPointVelocity(row, bodyB, b, k, -w * along);
    }
    add(row, -out.dot(across));
  }
}
