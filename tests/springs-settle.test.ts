import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { SPRING_REST } from '../src/springs.ts';

// Dynamics stage 1 (decision 755): a shock absorber's spring, let go, brings its slide back to rest
// (Kinematics.settleStep), and only the springs come back. The 9392 Quad Bike lifted: each shock
// absorber pressed 10 LDU of its 21 through the targets' door (Kinematics.targetStep, as a hand
// would, the steering held), then let go. Needs the library in ldraw/ and the models in omr/.
const quad = 'omr/9392-1 Quad Bike.mpd';
const ready = existsSync('ldraw/parts') && existsSync(quad);

describe('springs settle', () => {
  it.skipIf(!ready)('the 9392 Quad Bike, each shock absorber pressed 10 LDU and let go, comes back to rest within 40 steps', async () => {
    const { mech, parts } = await loadModel(quad, true);
    const kin = new Kinematics(mech, { lifted: true });
    const sprung = mech.joints.flatMap((j, i) => (j.spring ? [i] : []));
    expect(sprung.length).toBe(3);
    expect(kin.settleStep(1 / 30)).toBe(0);
    const at = (p: number) => new Vector3().setFromMatrixPosition(parts[p].matrix).applyMatrix4(kin.poses[mech.bodyOf[p]]);
    const used = parts.map((_, p) => p).filter((p) => mech.bodyOf[p] >= 0);
    for (const joint of sprung) {
      const steering = [...kin.steeringBodies()].filter((b) => kin.parentJoint[b] >= 0);
      const was = used.map(at);
      // Pressed: the way into the cylinder, as the rods are built 1 LDU from fully out.
      for (const b of steering) kin.drag.held.add(b);
      for (let i = 0; i < 10; i++) expect(kin.targetStep([{ row: kin.slideRow(mech.joints[joint]), rate: -1, weight: 1 }])).toBe(true);
      for (const b of steering) kin.drag.held.delete(b);
      expect(kin.slideOffset(joint)).toBeLessThan(-9.9);
      let steps = 0;
      while (steps < 300 && kin.settleStep(1 / 30) > 0) steps++;
      expect(steps).toBeLessThanOrEqual(40);
      for (const j of sprung) expect(Math.abs(kin.slideOffset(j))).toBeLessThanOrEqual(SPRING_REST);
      const off = Math.max(...used.map((p, k) => at(p).distanceTo(was[k])));
      expect(off).toBeLessThan(0.1);
    }
  });
});
