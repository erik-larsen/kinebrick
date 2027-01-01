// A drag may leave its own linkage a hair open, where that nearly locks: the 8880's rear arm p113, 0.0003 LDU.
// Dragging a front arm next closed that gap too, by moving the rear arm, which rests: 0.73 LDU, and its half
// shaft (p1406) 1.61 by p121; 0.10 and 0.22 by p105.
import { existsSync, readFileSync } from 'node:fs';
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

// A turn back that ends between two of the poses kept on the way out closes the loops as well (see turnBackOnTrail):
// the front arm's gap, left near its lock, closed with them, and its part p1408 went up to 1.9 LDU a frame, 11 in all.
it.each([33, 66])('the 8880, lifted: its front arm stays where it was left as its rear arm plays, a frame each %i ms', async (ms) => {
  const { mech, parts, kin: loaded } = await loadModel('models/8880-Super Car.mpd', false);
  const kin = new Kinematics(mech, { ...loaded.options, lifted: true });
  kin.scrub = loaded.scrub;
  const ok = () => kin.atLimit() === null;
  const frame = ((Math.PI / 2) * ms) / 1000;
  const jointOf = (part: number) => kin.parentLink(mech.bodyOf[part])!.joint;
  const hold = (part: number) => kin.holdWhatTheDragDoesntNeed(mech.bodyOf[part], () => kin.jointMotion(jointOf(part)) !== null, jointOf(part));
  // A frame of it, its holds let go and taken again where it falls short, as Play does.
  const turn = (part: number, by: number) => {
    const went = kin.turnJoint(jointOf(part), by, ok);
    if (Math.abs(went - by) <= 1e-9) return went;
    kin.letGoAfterDrag();
    hold(part);
    return went + kin.turnJoint(jointOf(part), by - went, ok);
  };
  hold(105);
  for (let went = 0; went > -0.21 + 1e-9; ) went += turn(105, Math.max(-frame, -0.21 - went));
  kin.letGoAfterDrag();
  const gap = kin.loopOpening().most;
  expect(gap).toBeGreaterThan(1e-4); // what it leaves open, or this test tells nothing
  const onCar = () => new Matrix4().copy(kin.poses[0]).invert().multiply(kin.poses[mech.bodyOf[1408]]).multiply(parts[1408].matrix).elements.slice(12, 15);
  const left = onCar();
  let strayed = 0;
  let at = 0;
  const ends: number[] = [];
  hold(113);
  for (const way of [1, -1, 1]) {
    for (let n = 0; n < 200; n++) {
      const went = turn(113, way * frame);
      at += went;
      strayed = Math.max(strayed, Math.hypot(...onCar().map((x, k) => x - left[k])));
      if (Math.abs(went) < 1e-4) break;
    }
    ends.push(at);
  }
  kin.letGoAfterDrag();
  expect(ends[0]).toBeGreaterThan(0.09);
  expect(ends[1]).toBeLessThan(-0.7);
  expect(strayed).toBeLessThan(0.01);
}, 120_000);

// Near its lock the front arm may stand 0.001 LDU open, and the rear arms, as they swing, steer the front wheels' links by
// 9e-5 of their own motion: so little that the gap is not theirs to close, and yet enough that after two steps it counted
// as moved. The third step closed it, and p1408 jumped by half an LDU, 0.92 in four frames and up to 5 in a play. The state is the
// page's own, as function 8 began to play there after function 7 (1 January 2027): in Node function 7 leaves no such gap.
it('the 8880, lifted: its front arm, left near its lock as the page left it, stays there as its rear arm plays', async () => {
  const { mech, parts, kin: loaded } = await loadModel('models/8880-Super Car.mpd', false);
  const kin = new Kinematics(mech, { ...loaded.options, lifted: true });
  kin.scrub = loaded.scrub;
  const left: { joint: number; turns: number[]; angles: [number, number][]; roots: [number, number[]][] } = JSON.parse(readFileSync('tests/fixtures/8880-front-arm-near-lock.json', 'utf8'));
  const rear = [113, 129].find((part) => kin.parentLink(mech.bodyOf[part])?.joint === left.joint)!;
  expect(rear).toBeDefined(); // or the state's numbers are of another reading of the model
  const state = kin.snapshot();
  for (const [body, pose] of left.roots) state.roots.set(body, new Matrix4().fromArray(pose));
  for (const [joint, angle] of left.angles) state.jointAngles[joint] = angle;
  kin.restore(state);
  expect(kin.loopOpening().most).toBeGreaterThan(8e-4); // open as on the page, or this test tells nothing
  expect(kin.loopOpening().most).toBeLessThan(2e-3);
  const onCar = () => new Matrix4().copy(kin.poses[0]).invert().multiply(kin.poses[mech.bodyOf[1408]]).multiply(parts[1408].matrix).elements.slice(12, 15);
  const was = onCar();
  kin.holdWhatTheDragDoesntNeed(mech.bodyOf[rear], () => kin.jointMotion(left.joint) !== null, left.joint);
  for (const angle of left.turns) expect(kin.turnJoint(left.joint, angle, () => kin.atLimit() === null)).toBeCloseTo(angle, 9);
  kin.letGoAfterDrag();
  expect(Math.hypot(...onCar().map((x, k) => x - was[k]))).toBeLessThan(0.01);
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
  // But for the two rotors, which spin free, geared to each other (the tail's shaft on one line): each is left turned a
  // hair as a whole, and the parts on it are home once that turn is taken off. Measured on 27 December 2026: the main
  // rotor 0.07 degrees, the tail's shaft 0.27; the limit of half a degree is far under what an eye sees on a rotor.
  const spun = [483, 1337].map((p) => kin.poses[mech.bodyOf[p]].clone().invert());
  const turnOf = (m: Matrix4) => (Math.acos(Math.min(1, (m.elements[0] + m.elements[5] + m.elements[10] - 1) / 2)) * 180) / Math.PI;
  expect(turnOf(spun[0])).toBeLessThan(0.5);
  expect(turnOf(spun[1])).toBeLessThan(0.5);
  const off = (undo: Matrix4) => parts.map((p, i) => Math.hypot(...undo.clone().multiply(kin.poses[mech.bodyOf[i]]).multiply(p.matrix).elements.slice(12, 15).map((x, k) => x - start[i][k])));
  const [as, main, tail] = [new Matrix4(), ...spun].map(off);
  expect(Math.max(...as.map((d, i) => Math.min(d, main[i], tail[i])))).toBeLessThan(0.05);
}, 120_000);
