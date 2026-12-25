import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

// A loose part off balance on a level shaft doesn't go round as the shaft turns (see Kinematics.looseOnTurning).
// The 956 Auto Chassis's gear lever stands on a shaft that the engine turns: held to it by the free-parts rule, on
// the first turn after the model was read it swung 5.5 degrees in three frames, until it met the frame.
const file = 'models/956-Auto Chassis.mpd';
const [ENGINE, LEVER, SHAFT] = [450, 559, 555];

describe('a loose part on a turning shaft', () => {
  it.skipIf(!existsSync('ldraw/parts') || !existsSync(file))("the 956's gear lever stands still from the engine's first step", async () => {
    const { mech, kin } = await loadModel(file, true);
    const turned = (part: number) => {
      const m = kin.poses[0].clone().invert().multiply(kin.poses[mech.bodyOf[part]]).elements;
      return (Math.acos(Math.max(-1, Math.min(1, (m[0] + m[5] + m[10] - 1) / 2))) * 180) / Math.PI;
    };
    const engine = kin.whole(mech.bodyOf[ENGINE]);
    const { joint } = kin.parentLink(engine)!;
    kin.holdWhatTheDragDoesntNeed(engine, () => kin.jointMotion(joint) !== null, joint);
    for (let step = 1; step <= 8; step++) {
      expect(kin.turnJoint(joint, -0.0233)).toBeCloseTo(-0.0233, 9);
      expect(turned(LEVER)).toBeLessThan(0.01);
      expect(turned(SHAFT)).toBeGreaterThan(3.9 * step);
    }
    // The other loose joints are held as before.
    expect(kin.drag.heldJoints.size).toBeGreaterThan(10);
  });
});
