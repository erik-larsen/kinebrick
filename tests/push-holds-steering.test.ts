import { existsSync } from 'node:fs';
import { Vector2, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { freePushStep, towedBy } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';
import { holdForPush, pushStep, rollsAlong, rollsStraight } from '../src/push.ts';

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

// The 42100's two tracks run free of each other: a push along took some of each and turned it by 31 degrees.
const excavator = 'omr/42100-1 Liebherr R 9800.mpd';
describe('a model on two free tracks', () => {
  it.skipIf(!ready || !existsSync(excavator))('goes straight as it is pushed along, and turns as it is pushed to the side', async () => {
    const { mech, parts, kin: loaded } = await loadModel(excavator, true);
    const push = (degrees: number) => {
      const kin = new Kinematics(mech, { lifted: false });
      kin.scrub = loaded.scrub;
      const body = kin.standingBody(0);
      const tread = mech.treads[kin.contactTreads[0]];
      const forward = new Vector3(0, 1, 0).cross(tread.axis.clone().transformDirection(kin.poses[tread.body])).normalize();
      // Grabbed ahead of its middle, where a push to the side can turn it.
      const at = new Vector3().setFromMatrixPosition(parts[mech.bodies[body].parts[0]].matrix).addScaledVector(forward, 100).applyMatrix4(kin.poses[body].clone().invert());
      const grab = () => at.clone().applyMatrix4(kin.poses[body]);
      const from = [grab(), kin.poses[body].clone()] as const;
      const target = grab().addScaledVector(forward.clone().applyAxisAngle(new Vector3(0, 1, 0), (degrees * Math.PI) / 180), 60);
      expect(rollsStraight(kin, body, grab(), forward)).toBe(true);
      kin.holdWhatTheDragDoesntNeed(body, () => rollsStraight(kin, body, grab(), forward));
      for (let n = 0; n < 60; n++) {
        const step = freePushStep(kin, body, grab(), kin.freeMotions(), target.clone().sub(grab()), (v) => v);
        if (!step) break;
        kin.advance(step.motion, 1);
      }
      const turned = kin.poses[body].clone().multiply(from[1].invert()).elements;
      return { along: grab().sub(from[0]).dot(forward), turned: Math.abs((Math.atan2(turned[8], turned[0]) * 180) / Math.PI) };
    };
    const straight = push(0);
    expect(straight.along).toBeGreaterThan(58);
    expect(straight.turned).toBeLessThan(0.01);
    expect(push(85).turned).toBeGreaterThan(1);
  }, 120_000);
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

// A pointer never goes dead straight. With the way along closed, what it went aside was all that was left of
// the push, and closing it turned the model: the 8204 on its fixed wheels by 168 degrees over 300 LDU, dragged
// back by a point near its front with the pointer 2 LDU in 100 aside, till the point grabbed led.
// Pushed straight across, a model that can turn does: the 42042, whose one motion on the ground rolls it, cannot.
const rolled: [string, boolean][] = [
  ['omr/8204-1 Sky Flyer 1.mpd', true], // on one solid axle
  ['models/856-Bulldozer.mpd', true], // on two free tracks
  ['omr/42042-1 Crawler Crane.mpd', false],
];
describe('a model dragged by a point that trails', () => {
  for (const [file, turns] of rolled) {
    const load = async () => {
      const { mech, parts, kin } = await loadModel(file, true);
      const body = kin.standingBody(0);
      const tread = mech.treads[kin.contactTreads[0]];
      const forward = new Vector3(0, 1, 0).cross(tread.axis.clone().transformDirection(kin.poses[tread.body])).normalize();
      const places = mech.bodies[body].parts.map((p) => new Vector3().setFromMatrixPosition(parts[p].matrix)).sort((a, b) => a.dot(forward) - b.dot(forward));
      const turned = () => {
        const e = kin.poses[body].elements;
        return Math.abs((Math.atan2(e[8], e[0]) * 180) / Math.PI);
      };
      return { kin, body, forward, ends: [places[0], places[places.length - 1]], turned };
    };
    it.skipIf(!ready || !existsSync(file))(`${file.split('/')[1]}: rolls back straight, the pointer a little aside, and ${turns ? 'turns' : 'stands'} where it is pulled straight across`, async () => {
      const { kin, body, forward, ends, turned } = await load();
      // Dragged as the viewer drags it, the ground seen from above as the screen.
      const drag = (end: Vector3, way: number, degrees: number) => {
        kin.reset();
        kin.letGoAfterDrag();
        const at = end.clone();
        const grab = () => at.clone().applyMatrix4(kin.poses[body]);
        const along = forward.clone().multiplyScalar(way);
        const pull = along.clone().applyAxisAngle(new Vector3(0, 1, 0), (degrees * Math.PI) / 180);
        const seen = (v: Vector3) => new Vector2(v.x, v.z);
        const from = grab();
        expect(rollsStraight(kin, body, grab(), along)).toBe(true);
        kin.holdWhatTheDragDoesntNeed(body, () => rollsStraight(kin, body, grab(), along));
        const tow = seen(from);
        for (let n = 1; n <= 20; n++) {
          const pointer = seen(from.clone().addScaledVector(pull, 10 * n));
          const heading = towedBy(tow, pointer);
          for (let i = 0; i < 60; i++) {
            const gap = pointer.clone().sub(seen(grab()));
            if (gap.length() < 0.5) break;
            const step = freePushStep(kin, body, grab(), kin.freeMotions(), gap, seen, [], 'try', undefined, true, heading);
            if (!step) break;
            kin.advance(step.motion, 1);
          }
        }
        return { along: grab().sub(from).dot(along), turned: turned() };
      };
      for (const end of ends) {
        for (const way of [1, -1]) {
          const went = drag(end, way, 6);
          expect(went.turned).toBeLessThan(0.01);
          expect(went.along).toBeGreaterThan(198);
        }
        const across = drag(end, 1, 90).turned;
        if (turns) expect(across).toBeGreaterThan(30);
        else expect(across).toBeLessThan(0.01);
      }
    }, 120_000);
    it.skipIf(!ready || !existsSync(file))(`${file.split('/')[1]}: a kept push rolls it straight too`, async () => {
      const { kin, body, forward, ends, turned } = await load();
      for (const end of ends) {
        for (const way of [1, -1]) {
          kin.reset();
          holdForPush(kin, body, end, true);
          const dir = forward.clone().multiplyScalar(way).applyAxisAngle(new Vector3(0, 1, 0), 0.1);
          for (let n = 0; n < 50; n++) expect(pushStep(kin, body, end, dir, 4)).toBe('moved');
          expect(turned()).toBeLessThan(0.01);
          kin.letGoAfterDrag();
        }
      }
    }, 120_000);
  }
});

// Its first step was off to the side by what damping the mix leaves (0.06 LDU in 1), and each step follows the
// last: without the roll rule 55 LDU took it 50 to the side and 12 along.
const helicopter = 'omr/9396-1 Helicopter.mpd';
it.skipIf(!ready || !existsSync(helicopter))('the 9396, pushed 55 LDU along its wheels, goes 55 LDU along them', async () => {
  const { mech, parts, kin } = await loadModel(helicopter, true);
  const body = kin.standingBody(0);
  const grab = new Vector3().setFromMatrixPosition(parts[mech.bodies[body].parts[0]].matrix);
  const tread = mech.treads[kin.contactTreads[0]];
  const along = new Vector3(0, 1, 0).cross(tread.axis.clone().transformDirection(kin.poses[tread.body])).normalize();
  const from = grab.clone().applyMatrix4(kin.poses[body]);
  const dir = along.clone();
  holdForPush(kin, body, grab);
  for (let n = 0; n < 55; n++) expect(pushStep(kin, body, grab, dir, 1)).toBe('moved');
  const went = grab.clone().applyMatrix4(kin.poses[body]).sub(from);
  expect(went.dot(along)).toBeCloseTo(55, 1);
  expect(went.addScaledVector(along, -went.dot(along)).length()).toBeLessThan(0.1);
}, 60_000);
