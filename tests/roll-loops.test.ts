import { existsSync } from 'node:fs';
import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { pushStep, rollsAlong } from '../src/push.ts';

// A push that rolls the model holds the parts of closed loops it doesn't need (Kinematics.holdAllThatRoll),
// but only those whose joint some free motion turns: a joint none turns is held for nothing at the
// press, and its loop may need it as soon as the model has moved.

const buggy = 'omr/8841-1 Dune Buggy - Desert Racer.mpd';
const bandit = 'omr/8815-1 Speedway Bandit.mpd';
const loader = 'omr/42049-1 Mine Loader.mpd';
const combine = 'omr/8274-1 Combine Harvester.mpd';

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
  // A loop part on an axle that must turn as the model rolls isn't held on it first: held so, it
  // turned with the axle, and the push stopped where it met the model (the 42049's beam p237 against
  // p190, the 8274's p178 against p0, after about 10 LDU, decision 746's gate). Held against the
  // frame, as before the loops were held first, it stays still against them.
  it.skipIf(!existsSync(loader) || !existsSync(combine) || !existsSync('ldraw/parts'))('the 42049 and 8274 roll 20 LDU with no beam turning on its axle', async () => {
    for (const [file, pushed, a, b] of [[loader, 447, 190, 237], [combine, 557, 0, 178]] as const) {
      const m = await loadModel(file, true);
      const kin = new Kinematics(m.mech, { lifted: false });
      const body = m.mech.bodyOf[pushed];
      const tread = m.mech.treads[kin.contactTreads[0]];
      const forward = new Vector3(0, 1, 0).cross(tread.axis.clone().transformDirection(kin.poses[tread.body])).normalize();
      const grab = new Vector3().setFromMatrixPosition(m.parts[pushed].matrix).applyMatrix4(kin.poses[body].clone().invert());
      kin.holdWhatTheDragDoesntNeed(body, () => rollsAlong(kin, body, grab.clone().applyMatrix4(kin.poses[body]), forward));
      const turn = () => new Quaternion().setFromRotationMatrix(kin.poses[m.mech.bodyOf[a]].clone().invert().multiply(kin.poses[m.mech.bodyOf[b]]));
      const before = turn();
      for (let n = 0; n < 10; n++) expect(pushStep(kin, body, grab, forward, 2)).toBe('moved');
      expect(before.angleTo(turn())).toBeLessThan(0.01);
    }
  });
});
