import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

// The steering bodies are found once, on the model as built, and kept (decision 428): a drag back
// after the steering has gone on play is still a steering drag, its tyres pivoting on the ground.
// Found afresh where the model then stood, with no exact motion left to find them by, they came
// back empty, and the 42120 Rescue Hovercraft's knob turned back by moving the whole model.
describe('the steering bodies are kept', () => {
  const file = existsSync('omr') ? readdirSync('omr').find((f) => f.startsWith('42120-1 ')) : undefined;
  it.skipIf(!file)("the 42120's knob, turned on play and back, steers both ways", async () => {
    const { mech, kin } = await loadModel(`omr/${file}`, true);
    const knob = mech.bodyOf[461];
    const joint = kin.parentLink(knob)!.joint;
    for (const way of [1, -1]) {
      kin.holdWhatTheDragDoesntNeed(knob, () => kin.jointMotion(joint) !== null, joint);
      expect(kin.dragSteers()).toBe(true);
      for (let n = 0; n < 6; n++) kin.turnJoint(joint, way * 0.05);
      kin.letGoAfterDrag();
    }
    // 0.375 of the 0.6: the first steps go by an exact motion (see tests/play-frame-still.test.ts).
    expect(kin.onPlay).toBeGreaterThan(0.3);
    expect(kin.steeringParts().length).toBeGreaterThan(0);
  });
});
