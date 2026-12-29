// The joints' angles as a test reads them, kin.jointAngles[joint] (see vite.config.ts). An error where the angle says
// nothing: the joint is one of a loose pin, which turns with what it hangs on (see src/loosePins.ts), and reads 0
// though the part on it has turned, as the 42065's body did by 21.6 degrees. A test that means that 0 reads
// kin.jointAngles.at(joint). A stand-in for a Kinematics has no such pins.
// It does not catch: whole lists of angles (kin.jointAngles.slice(), .map()); angles in a saved state
// (state.jointAngles[joint]); a Kinematics that the test calls by another name than kin; a joint that reads a hair
// instead of 0; and scripts outside the tests.
import { Kinematics } from '../src/kinematics.ts';

export function told(kin: Kinematics): number[] {
  const pins = new Set(kin.mech?.loosePins);
  if (!pins.size) return kin.jointAngles;
  const turned = (body: number) => {
    const e = kin.poses[0].clone().invert().multiply(kin.poses[body]).elements;
    return Math.acos(Math.min(1, (e[0] + e[5] + e[10] - 1) / 2)) > 0.01;
  };
  return new Proxy(kin.jointAngles, {
    get: (angles, key) => {
      const angle = Reflect.get(angles, key);
      const joint = kin.mech.joints[Number(key)];
      const bodies = joint ? [joint.bodyA, joint.bodyB] : [];
      if (Math.abs(angle) < 1e-6 && bodies.some((b) => pins.has(b)) && bodies.some((b) => !pins.has(b) && turned(b))) {
        throw new Error(`joint ${String(key)} is a loose pin's and reads 0, but the part on it has turned: read the part's own turn`);
      }
      return angle;
    },
  });
}
