// The three null spaces a model on the ground asks for in each search (its rows; with the springs held;
// and with the frame still too), each worked from the one before it (Options.nestNulls, see freeMotionsOf
// in src/kinematics.ts), are those taken apart afresh, to rounding, and the model goes where it went.
import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// The Go-Kart has no springs; the 42083 Bugatti Chiron stands on its four.
const CASES: [string, number][] = [['models/1972-Go-Kart.mpd', 0.3], ['omr/42083-1 Bugatti Chiron.mpd', 0.07]];

for (const [file, turn] of CASES) {
  it.skipIf(!existsSync(file) || !existsSync('ldraw/parts'))(`${file}, rolled by a wheel: every nested null space is the one taken apart afresh`, async () => {
    const { mech, parts } = await loadModel(file, file.startsWith('omr/'));
    const roll = (nestNulls: boolean) => {
      const kin = new Kinematics(mech, { nestNulls });
      const wheel = mech.treads[kin.contactTreads[0]].body;
      const joint = kin.parentLink(wheel)!.joint;
      Kinematics.nullCheck = nestNulls;
      Kinematics.nullCounts = { grown: 0, nested: 0, rebuilt: 0, unclear: 0, checked: 0, off: 0, dimension: 0 };
      try {
        kin.holdWhatTheDragDoesntNeed(wheel, () => kin.jointMotion(joint) !== null, joint);
        for (let went = 0; went < turn - 1e-9; went += 0.035) expect(kin.turnJoint(joint, 0.035)).toBeCloseTo(0.035, 9);
      } finally {
        Kinematics.nullCheck = false;
      }
      return { counts: Kinematics.nullCounts, at: parts.map((p, i) => new Vector3().setFromMatrixPosition(kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix))) };
    };
    const afresh = roll(false);
    const nested = roll(true);
    expect(afresh.counts.nested).toBe(0);
    expect(nested.counts.nested).toBeGreaterThan(0);
    expect(nested.counts.dimension).toBe(0);
    expect(nested.counts.off).toBeLessThan(1e-9);
    nested.at.forEach((p, i) => expect(p.distanceTo(afresh.at[i])).toBeLessThan(1e-6));
  }, 240_000);
}
