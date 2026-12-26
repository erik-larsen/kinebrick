import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// A motor's frame may ask for a step bigger than a drag's (up to 15 degrees). Where such a step
// reaches past a dead point it is refused, and it is then taken again in a drag's steps, which
// stop at the dead point (turnJointNearOrigin in src/kinematics.ts). Before, the stray rule came
// first: it held the strayed joints' bodies for the rest of the drag and went on another way. On
// the 851 Tractor that held three bodies of the three-point hitch (bodies 4, 5 and 6) for the rest
// of the Play, and the hitch went past its dead point by swinging parts that stay. The lever is
// p232; its joint's dead point lies about 3.55 degrees below where it is built: a drag in
// whole steps ended up to 2.5 degrees short of it, and now, its last steps smaller, at most 0.6. The model is lifted,
// as these five cases held the three bodies only so.
describe("a motor's big step across a dead point", () => {
  const tractor = 'omr/851-1 Tractor.mpd';
  it.skipIf(!existsSync(tractor))("holds no body of the 851 Tractor's hitch for the rest of the drag", async () => {
    const loaded = await loadModel(tractor, true);
    const degree = Math.PI / 180;
    // Each case: how far above its built place the lever starts, and the one step down asked of it.
    for (const [from, step] of [[5, 10], [7, 12], [9, 14], [10, 15], [11, 15]]) {
      const kin = new Kinematics(loaded.mech, { lifted: true });
      kin.scrub = loaded.kin.scrub;
      const body = loaded.mech.bodyOf[232];
      const joint = kin.parentLink(body)!.joint;
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      kin.turnJoint(joint, from * degree, () => true);
      const heldBefore = [...kin.drag.held];
      const turned = kin.turnJoint(joint, -step * degree, () => true, 15 * degree * (1 + 1e-9));
      expect([from, step, [...kin.drag.held]]).toEqual([from, step, heldBefore]);
      // It goes down past where it is built and stops at the dead point, short of what was asked.
      expect(from + turned / degree).toBeLessThan(-2.95);
      expect(from + turned / degree).toBeGreaterThan(-3.6);
      expect(kin.atDeadPoint(joint)).toBe(true);
    }
  });
});
