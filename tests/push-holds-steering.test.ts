import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { freePushStep } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';
import { rollsAlong } from '../src/push.ts';

// A model pushed along keeps its steering (Kinematics.holdSteeringPushed), and one rolled by a wheel its
// gear selector (holdSelectors): left free, the 8840 Rally Shock n' Roll Racer steered itself till a
// knuckle met its frame, and the 42107 Ducati's wheel turned the gearbox's selector drum along (gate 758's
// locomotion). Needs the library in ldraw/ and the models in omr/.
const racer = "omr/8840-1 Rally Shock n' Roll Racer.mpd";
const offRoader = 'omr/42037-1 Formula Off-Roader.mpd';
const ducati = 'omr/42107-1 Ducati Panigale V4 R.mpd';
const ready = existsSync('ldraw/parts');

describe('a model pushed along keeps its steering', () => {
  for (const file of [racer, offRoader]) {
    it.skipIf(!ready || !existsSync(file))(`${file.slice(4)}: 200 LDU each way, and no steering body turns`, async () => {
      const { mech, parts, kin: loaded } = await loadModel(file, true);
      for (const way of [1, -1]) {
        const kin = new Kinematics(mech, { lifted: false });
        kin.scrub = loaded.scrub;
        const body = kin.standingBody(0);
        const tread = mech.treads[kin.contactTreads[0]];
        const forward = new Vector3(0, 1, 0).cross(tread.axis.clone().transformDirection(kin.poses[tread.body])).normalize().multiplyScalar(way);
        const at = new Vector3().setFromMatrixPosition(parts[mech.bodies[body].parts[0]].matrix).applyMatrix4(kin.poses[body].clone().invert());
        const grab = () => at.clone().applyMatrix4(kin.poses[body]);
        // The pointer goes along, and a little aside, as a hand's does.
        const aside = forward.clone().cross(new Vector3(0, 1, 0)).multiplyScalar(20);
        const target = grab().addScaledVector(forward, 200).add(aside);
        kin.holdWhatTheDragDoesntNeed(body, () => rollsAlong(kin, body, grab(), forward));
        const joints = [...kin.steeringBodies()].map((b) => kin.parentLink(b)!.joint);
        expect(joints.length).toBeGreaterThan(0);
        const built = joints.map((j) => kin.jointAngles[j]);
        for (let n = 0; n < 250 && grab().sub(target).dot(forward) < -1; n++) {
          const step = freePushStep(kin, body, grab(), kin.freeMotions(), target.clone().sub(grab()), (v) => v);
          if (!step) break;
          kin.advance(step.motion, 1);
        }
        expect(Math.abs(grab().sub(target).dot(forward))).toBeLessThan(2);
        joints.forEach((j, i) => expect(kin.jointAngles[j]).toBeCloseTo(built[i], 4));
      }
    }, 60_000);
  }
});

describe('a model rolled by a wheel keeps its gear selector', () => {
  it.skipIf(!ready || !existsSync(ducati))("the 42107's drum stands still as its rear wheel turns; worked itself, it turns", async () => {
    const { mech, kin: loaded } = await loadModel(ducati, true);
    expect(mech.selectors).toEqual([137]);
    const drum = mech.bodyOf[137];
    const turn = (body: number) => {
      const kin = new Kinematics(mech, { lifted: false });
      kin.scrub = loaded.scrub;
      const joint = kin.parentLink(body)!.joint;
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      let went = 0;
      for (let n = 0; n < 20; n++) went += kin.turnJoint(joint, 0.05);
      return [went, kin.jointAngles[kin.parentLink(drum)!.joint]];
    };
    const [wheel, taken] = turn(mech.bodyOf[372]);
    expect(wheel).toBeCloseTo(1, 6);
    expect(Math.abs(taken)).toBeLessThan(1e-3); // STEERING_DRIFT in kinematics.ts: a selector that turns less is not held
    expect(Math.abs(turn(drum)[1])).toBeCloseTo(1, 6);
  }, 60_000);
});
