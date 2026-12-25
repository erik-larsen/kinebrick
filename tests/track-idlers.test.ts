import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// A track's idlers turn, and the beam they are in stays (see leastTiers in src/kinematics.ts). The 8851
// Excavator's loose track links are read with the wheels they lie on, 7 LDU off an idler's axle; the beam
// (p893) rocked on its pin to spare the idlers a turn, and met the beam p891 below it after 0.12 radian.
const model = 'models/8851-Excavator.mpd';
it.skipIf(!existsSync(model) || !existsSync('ldraw/parts'))("the 8851's sprocket turns its track's idlers without rocking their beam", async () => {
  const { mech } = await loadModel(model, true);
  const kin = new Kinematics(mech);
  const joint = kin.parentLink(mech.bodyOf[908])!.joint;
  const beam = kin.parentLink(mech.bodyOf[893])!.joint;
  const idler = kin.parentLink(mech.bodyOf[912])!.joint;
  kin.holdWhatTheDragDoesntNeed(mech.bodyOf[908], () => kin.jointMotion(joint) !== null, joint);
  for (let n = 0; n < 5; n++) expect(kin.turnJoint(joint, 0.1)).toBeCloseTo(0.1, 6);
  expect(Math.abs(kin.revoluteTurn(beam))).toBeLessThan(1e-3);
  expect(Math.abs(kin.revoluteTurn(idler))).toBeCloseTo(0.5 * 2.56, 2);
}, 60_000);
