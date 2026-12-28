import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// A drag on play goes back by the poses it passed (see Kinematics.trail). The 42122 Jeep Wrangler's knob
// (p85) steers its wheels on play: turned out and back, the front axle stood 13 degrees out.
const model = 'omr/42122-1 Jeep Wrangler.mpd';
it.skipIf(!existsSync(model))("the 42122's steering knob, turned back, takes the model back the way it came", async () => {
  const { mech, kin: loaded } = await loadModel(model, true);
  // Its hub on the steering crank (p155) held along both its stubs, as it was read until 28 December 2026: only then does
  // the steering need play (see "a link's hub on the stub of a crank in a rocking axle" in axle-slides.test.ts).
  for (const j of mech.joints) if (j.kind === 'slide' && j.turns && [j.bodyA, j.bodyB].includes(mech.bodyOf[155])) Object.assign(j, { kind: 'revolute', turns: undefined, sliding: undefined, range: undefined });
  const kin = new Kinematics(mech, { lifted: false });
  kin.scrub = loaded.scrub;
  const body = mech.bodyOf[85];
  const joint = kin.parentLink(body)!.joint;
  const angles = () => mech.joints.map((_, j) => kin.revoluteTurn(j));
  const apart = (a: number[]) => Math.max(...angles().map((x, j) => Math.abs(Math.sin((x - a[j]) / 2) * 2)));
  const built = angles();
  const hold = () => kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);

  hold();
  for (let n = 0; n < 5; n++) expect(kin.turnJoint(joint, 0.05)).toBeCloseTo(0.05, 6);
  expect(kin.onPlay).toBeGreaterThan(0);
  expect(apart(built)).toBeGreaterThan(0.1);
  kin.letGoAfterDrag();

  // Back in a drag of its own, in steps of another length.
  hold();
  for (const step of [0.1, 0.1, 0.05]) expect(kin.turnJoint(joint, -step)).toBeCloseTo(-step, 6);
  expect(apart(built)).toBeLessThan(1e-3);
  kin.letGoAfterDrag();

  // Moved by something else in between, it doesn't go back by poses that no longer hold.
  hold();
  for (let n = 0; n < 3; n++) kin.turnJoint(joint, 0.05);
  kin.letGoAfterDrag();
  const wheel = mech.treads[0].body;
  const link = kin.parentLink(wheel)!.joint;
  kin.holdWhatTheDragDoesntNeed(wheel, () => kin.jointMotion(link) !== null, link);
  kin.turnJoint(link, 0.3);
  kin.letGoAfterDrag();
  const rolled = kin.revoluteTurn(link);
  hold();
  expect(kin.turnJoint(joint, -0.05)).toBeCloseTo(-0.05, 6);
  expect(Math.abs(kin.revoluteTurn(link) - rolled)).toBeLessThan(0.1);
  kin.letGoAfterDrag();
}, 120_000);

// Part of the way between two kept poses the loops may stand open: the 8865 Test Car's arm p37, turned back by
// steps that fall between them, had its loops 1.8 LDU open, and p912 1.1. They are closed there. The 42037 Formula
// Off-Roader's p0 stands a hair past a slide's end once closed: it goes to the pose before, and isn't stopped.
const testCar = 'models/8865-Test Car.mpd';
const offRoader = 'omr/42037-1 Formula Off-Roader.mpd';
it.skipIf(!existsSync(testCar) || !existsSync(offRoader)).each([
  [testCar, 37],
  [testCar, 912],
  [offRoader, 0],
])('%s: the arm p%d, turned back between its kept poses, keeps its loops closed', async (file, part) => {
  const { mech, kin: loaded } = await loadModel(file, true);
  const kin = new Kinematics(mech, { lifted: false });
  kin.scrub = loaded.scrub;
  const body = mech.bodyOf[part];
  const { joint } = kin.parentLink(body)!;
  const allowed = () => kin.atLimit() === null;
  const at = kin.revoluteTurn(joint);
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  for (let n = 0; n < 5; n++) expect(kin.turnJoint(joint, 0.02, allowed)).toBeCloseTo(0.02, 6);
  let out = 0.1;
  for (let n = 0; n < 12 && out > 1e-9; n++) {
    const went = kin.turnJoint(joint, -Math.min(0.013, out), allowed);
    expect(went).not.toBe(0);
    out += went;
    expect(kin.loopOpening().most).toBeLessThan(0.05);
  }
  expect(kin.revoluteTurn(joint)).toBeCloseTo(at, 6);
}, 60_000);
