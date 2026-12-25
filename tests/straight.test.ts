import { existsSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { askedAlong, crooked, slidSideways, steeredBy, turnedBy, wheelTurned, type Wheel } from '../scripts/drags/straight.ts';
import { loadModel } from '../scripts/load-model.ts';

// Four wheels round (x, z), the model turned by `heading`, its front wheels steered by `steer` on top; the
// right wheels' axles point the other way.
const car = (x: number, z: number, heading: number, steer = 0): Wheel[] =>
  [[-50, 80], [50, 80], [-50, -80], [50, -80]].map(([across, along], i) => {
    const turned = heading + (i < 2 ? steer : 0);
    const side = i % 2 ? -1 : 1;
    return {
      center: [x + across * Math.cos(heading) + along * Math.sin(heading), 0, z - across * Math.sin(heading) + along * Math.cos(heading)],
      axle: [side * Math.cos(turned), 0, -side * Math.sin(turned)],
    };
  });
const steps = Array.from({ length: 101 }, (_, i) => i / 100);

test('a model rolled straight does not slide', () => {
  expect(slidSideways(steps.map((s) => car(0, 300 * s, 0)))).toBeCloseTo(0, 6);
});

test('a model that slides is found, whatever way it goes', () => {
  // The 42042 on claude/solver-760, 25 December 2026: 371 forward and 224 to the side, not turned.
  expect(slidSideways(steps.map((s) => car(-224 * s, 371 * s, 0)))).toBeCloseTo(224, 6);
});

test('a steered model goes round a bend without sliding', () => {
  // Round a point level with the back axle, 400 LDU aside; the front wheels steered to it.
  const radius = 400;
  const steer = Math.atan(160 / radius);
  const frames = steps.map((s) => {
    const heading = 0.8 * s;
    // The middle of the back axle on the circle, the model's middle 80 ahead of it.
    const [bx, bz] = [radius - radius * Math.cos(heading), radius * Math.sin(heading)];
    return car(bx + 80 * Math.sin(heading), bz + 80 * Math.cos(heading), heading, steer);
  });
  // 320 LDU along the bend.
  expect(slidSideways(frames)).toBeLessThan(10);
});

test('tracks that turn on the spot do not slide as a whole', () => {
  expect(slidSideways(steps.map((s) => car(0, 0, s)))).toBeLessThan(1);
});

test('how far the model turned is added up, and told from its steering', () => {
  const nose = (heading: number) => [Math.cos(heading), 0, -Math.sin(heading)];
  // Round by 200 degrees, its front wheels steered 20 degrees on the way.
  const turn = (200 * Math.PI) / 180;
  const noses = steps.map((s) => nose(turn * s));
  expect(turnedBy(noses)).toBeCloseTo(200, 6);
  expect(turnedBy([...noses, ...[...noses].reverse()])).toBeCloseTo(0, 6);
  expect(steeredBy(noses, steps.map((s) => car(0, 0, turn * s, (Math.sin(s * Math.PI) * 20 * Math.PI) / 180)))).toBeCloseTo(20, 6);
  expect(steeredBy(noses, steps.map((s) => car(0, 0, turn * s)))).toBeCloseTo(0, 6);
});

test('how far the pointer asks grows as the model goes from the camera', () => {
  // The camera 100 behind the grab and 100 above it; a ray through a point on the way.
  const ray = (to: number) => [0, -100, 100 + to];
  expect(askedAlong([0, 0, 0], [0, 0, 1], [0, 100, -100], ray(50))).toBeCloseTo(50, 6);
  expect(askedAlong([0, 0, 0], [0, 0, 1], [0, 100, -100], ray(400))).toBeCloseTo(400, 6);
  expect(askedAlong([0, 0, 0], [0, 0, 1], [0, 100, -100], ray(-60))).toBeCloseTo(-60, 6);
});

test('what slides or goes too far fails, what is near what was asked does not', () => {
  // The 42042, pushed on claude/solver-760 before and after the mend of its strings, 25 December 2026.
  expect(crooked({ asked: 194.6, went: 479.2, sideways: 248.6 })).toHaveLength(2);
  expect(crooked({ asked: 194.6, went: 193.8, sideways: 0 })).toEqual([]);
  // The two that came nearest on preview: the 42116 the furthest, the 8270 the most sideways.
  expect(crooked({ asked: 723, went: 812.4, sideways: 0 })).toEqual([]);
  expect(crooked({ asked: 653.1, went: 348, sideways: 46.6 })).toEqual([]);
});

// The 8835's front axle drives its forks and turns inside its two wheels (p231, p232), which stand still. The
// test took their joints' turn for the wheels', and called the forks' row a drive (gate 760).
const forklift = existsSync('omr') && existsSync('ldraw/parts') ? readdirSync('omr').find((f) => f.startsWith('8835-1 ')) : undefined;
test.skipIf(!forklift)('a wheel stands still where its axle turns inside it', async () => {
  const { mech, kin } = await loadModel('omr/' + forklift, true);
  const wheels = [14, 18, 231, 232].map((part) => mech.bodyOf[part]);
  const places = () => wheels.map((b) => kin.poses[kin.standingBody(b)].clone().invert().multiply(kin.poses[b]).toArray());
  const turn = (part: number, by: number) => {
    const body = mech.bodyOf[part];
    const { joint } = kin.parentLink(body)!;
    const before = places();
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    kin.turnJoint(joint, by, () => true);
    kin.letGoAfterDrag();
    return places().map((now, k) => wheelTurned(before[k], now));
  };
  const axle = kin.parentLink(wheels[2])!.joint;
  const forks = turn(212, 9); // the crank that raises the forks
  expect(Math.abs(kin.jointAngles[axle])).toBeGreaterThan(0.2);
  expect(Math.max(...forks)).toBeLessThan(0.001);
  expect(turn(231, 0.5)[2]).toBeCloseTo(0.5, 2); // the wheel itself, rolled
});
