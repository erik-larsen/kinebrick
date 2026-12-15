import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { pushStep, rollsAlong } from '../src/push.ts';

// A push that rolls the model holds the parts of closed loops it doesn't need (Kinematics.holdAllThatRoll),
// but only those whose joint some free motion turns: a joint none turns is held for nothing at the
// press, and its loop may need it as soon as the model has moved.

const buggy = 'omr/8841-1 Dune Buggy - Desert Racer.mpd';
const bandit = 'omr/8815-1 Speedway Bandit.mpd';

// Pushes the standing body along its first tread's rolling way, in steps of 2 LDU; how far it went.
async function rolled(file: string, way: number, steps: number): Promise<number> {
  const m = await loadModel(file, true);
  const kin = new Kinematics(m.mech, { lifted: false });
  const body = kin.standingBody(0);
  const tread = m.mech.treads[kin.contactTreads[0]];
  const forward = new Vector3(0, 1, 0).cross(tread.axis.clone().transformDirection(kin.poses[tread.body])).normalize().multiplyScalar(way);
  const grab = new Vector3().setFromMatrixPosition(m.parts[m.mech.bodies[body].parts[0]].matrix).applyMatrix4(kin.poses[body].clone().invert());
  kin.holdWhatTheDragDoesntNeed(body, () => rollsAlong(kin, body, grab.clone().applyMatrix4(kin.poses[body]), forward));
  const start = grab.clone().applyMatrix4(kin.poses[body]);
  const dir = forward.clone();
  for (let n = 0; n < steps; n++) if (pushStep(kin, body, grab, dir, 2) !== 'moved') break;
  return grab.clone().applyMatrix4(kin.poses[body]).distanceTo(start);
}

describe('a rolling push holds only the loop parts a motion turns', () => {
  // Its axle p25 (joint 3) is in a loop, and no free motion turns it at the press: held, the push
  // stuck after its first step; free, it turns 0.07 radians in 40 LDU.
  it.skipIf(!existsSync(buggy) || !existsSync('ldraw/parts'))('the 8841 rolls 100 LDU each way', async () => {
    expect(await rolled(buggy, 1, 50)).toBeGreaterThan(99);
    expect(await rolled(buggy, -1, 50)).toBeGreaterThan(99);
  });
  // The loop holds a rolling push takes first are let go where they turn the joints far more for
  // each LDU than the push would without them, as holdLoops' own are: the 8815's engine, its rod
  // and crank held first, stuck after 1 LDU.
  it.skipIf(!existsSync(bandit) || !existsSync('ldraw/parts'))('the 8815 rolls 100 LDU each way', async () => {
    expect(await rolled(bandit, 1, 50)).toBeGreaterThan(99);
    expect(await rolled(bandit, -1, 50)).toBeGreaterThan(99);
  });
});
