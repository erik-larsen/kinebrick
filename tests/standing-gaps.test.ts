// A drag may leave its own linkage a hair open, where that nearly locks: the 8880's rear arm p113, 0.0003 LDU.
// Dragging a front arm next closed that gap too, by moving the rear arm, which rests: 0.73 LDU, and its half
// shaft (p1406) 1.61 by p121; 0.10 and 0.22 by p105.
import { existsSync } from 'node:fs';
import { Matrix4 } from 'three';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { loadPinsAsDrawn } from './pins-as-drawn.ts';

it.each([[121], [105]])('the 8880, lifted: its rear arm, left where it was swung to, stays there as front arm p%i is swung', async (front) => {
  const { mech, parts, kin: loaded } = await loadModel('models/8880-Super Car.mpd', false);
  const kin = new Kinematics(mech, { ...loaded.options, lifted: true });
  kin.scrub = loaded.scrub;
  const swing = (part: number, angle: number, steps: number) => {
    const body = mech.bodyOf[part];
    const joint = kin.parentLink(body)!.joint;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    let turned = 0;
    for (let i = 0; i < steps; i++) turned += kin.turnJoint(joint, angle);
    kin.letGoAfterDrag();
    return turned;
  };
  const onCar = (part: number) => new Matrix4().copy(kin.poses[0]).invert().multiply(kin.poses[mech.bodyOf[part]]).multiply(parts[part].matrix).elements.slice(12, 15);
  const far = (a: number[], b: number[]) => Math.hypot(...a.map((x, k) => x - b[k]));

  expect(swing(113, -0.0262, 8)).toBeCloseTo(-0.2096, 6);
  expect(kin.loopOpening().most).toBeGreaterThan(1e-4); // what it leaves open, or this test tells nothing
  const [arm, shaft] = [onCar(113), onCar(1406)];
  expect(swing(front, -0.0262, 8)).toBeCloseTo(-0.2096, 6);
  expect(far(onCar(113), arm)).toBeLessThan(0.001);
  expect(far(onCar(1406), shaft)).toBeLessThan(0.001);
  // And the gap is no larger for it.
  expect(kin.loopOpening().most).toBeLessThan(1e-3);
}, 120_000);

// Left on play, 1.8 LDU open, the loops' other small gaps are that play too: they close as the lever goes back.
it.skipIf(!existsSync('omr/9396-1 Helicopter.mpd'))('the 9396, its rotor lever out on play: turned back, without the kept poses, every part comes home', async () => {
  const { mech, parts, kin: loaded } = await loadPinsAsDrawn('omr/9396-1 Helicopter.mpd');
  const kin = new Kinematics(mech, { ...loaded.options });
  kin.scrub = loaded.scrub;
  kin.keepsPoses = false;
  const places = () => parts.map((p, i) => new Matrix4().copy(kin.poses[mech.bodyOf[i]]).multiply(p.matrix).elements.slice(12, 15));
  const start = places();
  const body = mech.bodyOf[253];
  const joint = kin.parentLink(body)!.joint;
  const turn = (angle: number) => {
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    let turned = 0;
    for (let i = 0; i < 2; i++) turned += kin.turnJoint(joint, angle, () => kin.atLimit() === null);
    kin.letGoAfterDrag();
    return turned;
  };
  expect(turn(0.05)).toBeCloseTo(0.1, 6);
  expect(kin.loopOpening().most).toBeGreaterThan(1);
  expect(turn(-0.05)).toBeCloseTo(-0.1, 6);
  expect(Math.max(...places().map((v, i) => Math.hypot(...v.map((x, k) => x - start[i][k]))))).toBeLessThan(0.05);
}, 120_000);
