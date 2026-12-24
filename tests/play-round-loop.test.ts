import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// The 8466 4 X 4 Off-Roader's left rear wheel: two arms (p1056, p1057) 110 LDU long and two track links
// (p1130, p1131) 100 long, which part by half an LDU over its travel. The links and the knuckle hang on
// balls alone, in no tree: a loop through them has the clearances of all its joints.
const model = 'omr/8466-1 4 X 4 Off-Roader.mpd';
it.skipIf(!existsSync(model) || !existsSync('ldraw/parts'))("the 8466's rear suspension arm goes up to its shock absorber's end", async () => {
  const { mech } = await loadModel(model, true);
  const kin = new Kinematics(mech, { lifted: true });
  const arm = mech.bodyOf[1057];
  const { joint } = kin.parentLink(arm)!;
  kin.holdWhatTheDragDoesntNeed(arm, () => kin.jointMotion(joint) !== null, joint);
  let turned = 0;
  for (let i = 0; i < 9; i++) turned += kin.turnJoint(joint, 0.02, () => kin.atLimit() === null);
  expect(turned).toBeCloseTo(0.18, 3);
}, 60_000);
