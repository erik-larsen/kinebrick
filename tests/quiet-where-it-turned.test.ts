// Put back three times running in a drag, closing the loops again (closeQuietly in src/kinematics.ts) was
// tried only each eighth time, whatever the step had done, so closings that helped were left out: the
// 42113's tilting nacelles came home 0.73 degrees out, not 0.39. Now a step where closing as usual turned
// a joint further than wherever closing again was put back is tried all the same. The 42060's first
// control shows it: it goes on only where closing again is tried.
import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

const model = 'omr/42060-1 Roadwork Crew.mpd';
it.skipIf(!existsSync(model))('a step that turned a joint further than any put back is closed again, however often it was put back', async () => {
  const { mech, kin: loaded } = await loadModel(model, true);
  // Eight steps, each as if closing again had just been put back many times where a joint had turned by `putBack`.
  const turned = (putBack: number) => {
    const kin = new Kinematics(mech);
    kin.scrub = loaded.scrub;
    const body = mech.bodyOf[156];
    const joint = kin.parentLink(body)!.joint;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    let gone = 0;
    for (let n = 0; n < 8; n++) {
      Object.assign((kin as unknown as { drag: object }).drag, { quietIdle: 9, quietBack: putBack });
      gone += kin.turnJoint(joint, 0.05);
    }
    return gone;
  };
  expect(turned(0)).toBeGreaterThan(0.2); // tried: 0.25 radian
  expect(turned(1e9)).toBeLessThan(0.2); // left out: 0.15
}, 60_000);
