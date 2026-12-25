import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

// Where a linkage stands stretched out, at the furthest it reaches, a turn ends there, whatever the size of its
// steps, and turns back (see turnJointNearOrigin). The links of the 42076 Hovercraft's bow ramp are stretched
// out as its gear p348 has turned 3.566 radians. In steps of 1 and 21 degrees the turn ended past that, its
// loops 0.011 and 0.11 LDU open, and from no end could the ramp be turned back. Needs ldraw/ and omr/.
const file = 'omr/42076-1 Hovercraft.mpd';

describe('a linkage turned to its furthest reach', () => {
  it.skipIf(!existsSync('ldraw/parts') || !existsSync(file))('ends there at any step size, and comes back', { timeout: 120_000 }, async () => {
    const { mech, parts, kin } = await loadModel(file, true);
    const gear = mech.bodyOf[348];
    const { joint } = kin.parentLink(gear)!;
    const start = kin.snapshot();
    const place = () => {
      const frame = kin.poses[0].clone().invert();
      return parts.map((p, i) => new Vector3().setFromMatrixPosition(frame.clone().multiply(kin.poses[mech.bodyOf[i]]).multiply(p.matrix)));
    };
    const asBuilt = place();
    for (const degrees of [1, 3, 6, 21]) {
      const step = (degrees * Math.PI) / 180;
      kin.letGoAfterDrag();
      kin.restore(start);
      kin.holdWhatTheDragDoesntNeed(gear, () => kin.jointMotion(joint) !== null, joint);
      let turned = 0;
      for (let went = step; went > 0.999 * step && turned < 4; turned += went) went = -kin.turnJoint(joint, -step, undefined, step);
      expect(turned).toBeGreaterThan(3.555);
      expect(turned).toBeLessThan(3.567);
      expect(kin.loopOpening().most).toBeLessThan(1e-3);
      while (turned > 1e-9) {
        const back = kin.turnJoint(joint, Math.min(step, turned), undefined, step);
        expect(back).toBeGreaterThan(1e-6);
        turned -= back;
      }
      place().forEach((p, i) => expect(p.distanceTo(asBuilt[i])).toBeLessThan(0.01));
    }
  });
});
