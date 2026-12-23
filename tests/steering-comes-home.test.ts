import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// The 42037 Formula Off-Roader's front arm (p0), lifted and let go: its drag steers the wheels a little, and
// with the steering held there its springs stood up to 0.46 LDU out.
const model = 'omr/42037-1 Formula Off-Roader.mpd';
it.skipIf(!existsSync(model) || !existsSync('ldraw/parts'))("the 42037's springs and its steering come home after its front arm is lifted", async () => {
  const { mech, kin: read } = await loadModel(model, true);
  const kin = new Kinematics(mech, {});
  kin.scrub = read.scrub;
  const ok = () => kin.atLimit() === null;
  const arm = mech.bodyOf[0];
  const { joint } = kin.parentLink(arm)!;
  const springs = mech.joints.flatMap((j, i) => (j.spring && j.kind === 'slide' ? [i] : []));
  const out = () => Math.max(...springs.map((j) => Math.abs(kin.slideOffset(j))));
  const steering = [...kin.steeringBodies()].map((b) => kin.parentLink(b)!.joint).filter((j) => mech.joints[j].kind === 'revolute');
  const steered = () => Math.max(...steering.map((j) => Math.abs(kin.revoluteTurn(j))));
  kin.holdWhatTheDragDoesntNeed(arm, () => kin.jointMotion(joint) !== null, joint);
  for (let i = 0; i < 10; i++) kin.turnJoint(joint, 0.02, ok);
  kin.letGoAfterDrag();
  expect(out()).toBeGreaterThan(1);
  expect(steered()).toBeGreaterThan(0.1);
  for (let i = 0; i < 300 && kin.settleStep(1 / 30, ok); i++);
  expect(out()).toBeLessThan(0.05);
  expect(steered()).toBeLessThan(0.01);
}, 60_000);
