import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

// A Flex-System cable that runs round a bend in its hose keeps its length between the hose's two
// mouths: pushed in at one end, it comes out as far at the other (see bentCables and constraints/cables.ts).
describe('a cable round a bend', () => {
  const helicopter = 'omr/8856-1 Whirlwind Rescue.mpd';
  it.skipIf(!existsSync(helicopter))("ties the 8856's control stick to its bellcrank", async () => {
    const { mech, kin } = await loadModel(helicopter, true);
    expect(mech.cables).toHaveLength(1);
    const { ends } = mech.cables![0];
    expect(ends.map((e) => e.body)).toEqual([mech.bodyOf[149], mech.bodyOf[151]]);
    expect(ends.map((e) => e.mount)).toEqual([0, 0]);
    // How far each end stands out of its mouth.
    const out = () => ends.map((e) => new Vector3().copy(e.at).applyMatrix4(kin.poses[e.body]).distanceTo(new Vector3().copy(e.mouth).applyMatrix4(kin.poses[e.mount])));
    const [stick, crank] = [159, 375].map((p) => kin.parentLink(mech.bodyOf[p])!.joint);
    const built = out();
    for (const way of [0.02, -0.02]) {
      const before = kin.snapshot();
      kin.holdWhatTheDragDoesntNeed(mech.bodyOf[159], () => kin.jointMotion(stick) !== null, stick);
      for (let i = 0; i < 10; i++) kin.turnJoint(stick, way, () => true);
      const now = out();
      expect(Math.abs(kin.jointAngles[crank])).toBeGreaterThan(0.1);
      expect(Math.abs(now[0] - built[0])).toBeGreaterThan(5);
      expect(now[0] - built[0] + now[1] - built[1]).toBeCloseTo(0, 4);
      kin.letGoAfterDrag();
      kin.restore(before);
    }
  });

  // Straight ones are rods (see flexCables).
  for (const model of ['omr/8836-1 Sky Ranger.mpd', 'omr/8828-1 Front End Loader.mpd']) {
    it.skipIf(!existsSync(model))(`is none of ${model.slice(4, 10)}'s`, async () => {
      expect((await loadModel(model, true)).mech.cables).toBeUndefined();
    });
  }
});
