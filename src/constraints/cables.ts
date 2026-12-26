// Cables that run round a bend: a Flex-System cable in its hose (see Mechanism.cables).

import { Vector3 } from 'three';
import type { Kinematics } from '../kinematics.ts';
import { addPointVelocity, BodyRow, type Equations } from './equations.ts';

export function cables(solver: Kinematics, eq: Equations) {
  // The hose lies still between its two mouths and the cable in it keeps its length, so what is out of
  // one mouth and what is out of the other stay the same together: pushed in at one end, the cable comes
  // out as far at the other. It pushes as well as pulls. Each end runs straight from its mouth.
  for (const { ends } of solver.mech.cables ?? []) {
    const row = new BodyRow(eq.n);
    let off = 0;
    for (const { body, at, mouth, mount } of ends) {
      const end = at.clone().applyMatrix4(solver.poses[body]);
      const from = mouth.clone().applyMatrix4(solver.poses[mount]);
      const out = new Vector3().subVectors(end, from);
      const length = out.length();
      off += length - at.distanceTo(mouth);
      out.divideScalar(length);
      for (let k = 0; k < 3; k++) {
        addPointVelocity(row, body, end, k, out.getComponent(k));
        addPointVelocity(row, mount, from, k, -out.getComponent(k));
      }
    }
    eq.add(row, -off);
  }
}
