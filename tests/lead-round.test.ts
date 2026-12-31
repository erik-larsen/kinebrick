import { existsSync } from 'node:fs';
import { Matrix4, Ray, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { driven, leadRound, leftOnTheWay, type Page, type Place, roundWith, type Stand, type View } from '../scripts/drags/lead.ts';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { knobTurn } from '../src/turn.ts';

// A page with one wheel that rolls along the ground as it turns, owed its turn by the viewer's own rule (knobTurn).
// It works for one frame at a time, each `frameMs` long, and turns the wheel at most 0.2 radians in it. For its
// first `searchMs` it looks for the pins that hold the wheel, and takes no notice of the pointer meanwhile.
const RADIUS = 50;
// `rolls`: how far it rolls on the screen for each radian, against the circle the pointer is led on.
function wheelPage(frameMs: number, searchMs = 0, rolls = 1) {
  let [time, turned, owed] = [0, 0, 0];
  let last: [number, number] = [RADIUS, 0];
  const hub = (): [number, number] => [-turned * RADIUS * rolls, 0]; // it rolls the other way on the screen: y is up here
  const ray = ([x, y]: [number, number]) => new Ray(new Vector3(x, y, 100), new Vector3(0, 0, -1));
  const frame = () => {
    time += frameMs;
    const step = Math.sign(owed) * Math.min(Math.abs(owed), 0.2);
    turned += step;
    owed -= step;
  };
  const page: Page = {
    hub: async () => hub(),
    moveTo: async (x, y) => {
      if (time >= searchMs) owed += knobTurn({ hub: new Vector3(...hub(), 0), dir: new Vector3(0, 0, 1), from: ray(last), to: ray([x, y]), minRadius: RADIUS / 2 })!;
      last = [x, y];
      // The clock goes on by a sixtieth of a second for each move, and the page draws the frames it can in it.
      const until = moves++ * (1000 / 60);
      while (time < until) frame();
    },
    takenIn: async () => {
      while (time < searchMs || Math.abs(owed) > 1e-9) frame();
      return true;
    },
    turned: async () => turned,
  };
  let moves = 1;
  return { page, turned: () => turned + owed };
}
const start = { centre: [0, 0] as [number, number], from: 0, radius: RADIUS };

test('a slow page turns the wheel as far as a fast one', async () => {
  const fast = wheelPage(1000 / 60);
  expect((await leadRound(fast.page, start, 2, 144)).late).toBe(0);
  expect(Math.abs(fast.turned())).toBeGreaterThan(4 * Math.PI * 0.9);
  for (const slow of [wheelPage(100), wheelPage(500), wheelPage(1000 / 60, 4000)]) {
    await leadRound(slow.page, start, 2, 144);
    expect(slow.turned()).toBeCloseTo(fast.turned(), 6);
  }
});

test('led by the clock, a page that looks for pins loses the turns, and one that is only slow does not', async () => {
  const byClock = (page: Page): Page => ({ ...page, takenIn: async () => true });
  const fast = wheelPage(1000 / 60);
  await leadRound(fast.page, start, 2, 144);
  const searching = wheelPage(1000 / 60, 4000);
  await leadRound(byClock(searching.page), start, 2, 144);
  expect(searching.turned()).toBe(0);
  const slow = wheelPage(500);
  await leadRound(byClock(slow.page), start, 2, 144);
  expect(slow.turned()).toBeCloseTo(fast.turned(), 6);
});

test('a wheel turns as far as the pointer is led, however far it rolls on the screen meanwhile', async () => {
  for (const rolls of [0, 0.5, 1, 2, 4]) {
    const wheel = wheelPage(1000 / 60, 0, rolls);
    const led = await leadRound(wheel.page, start, 2, 144);
    expect(Math.abs(wheel.turned())).toBeCloseTo(4 * Math.PI, 1);
    expect(led.most).toBeGreaterThan(0.9);
    expect(led.most).toBeLessThan(1.1);
    expect(led.turnedBack).toBe(false);
  }
});

test('it says where a wheel turned back or ran on, though the pointer was led evenly one way', async () => {
  const angles = [0, 0.1, 0.2, 0.7, 0.6, 0.7];
  let i = 0;
  const odd: Page = { hub: async () => [0, 0], moveTo: async () => {}, takenIn: async () => true, turned: async () => angles[i++] };
  const led = await leadRound(odd, start, 5 / (20 * Math.PI), 5); // 0.1 radians at a move
  expect(led.most).toBeCloseTo(5, 6);
  expect(led.turnedBack).toBe(true);
});

test('the view goes round with a wheel by as much as its axle goes round, and sees it as before', () => {
  const middle: [number, number, number] = [300, 20, -100];
  const axle = (angle: number): [number, number, number] => [Math.cos(angle), 0, Math.sin(angle)];
  const start = { eye: [500, 150, 250] as [number, number, number], target: [280, 60, -60] as [number, number, number] };
  // How a point of the view stands to the wheel: along its axle, up, and across, whichever way the axle points.
  const stands = (p: [number, number, number], angle: number) => {
    const [x, z] = [p[0] - middle[0], p[2] - middle[2]];
    return [x * Math.cos(angle) + z * Math.sin(angle), p[1] - middle[1], z * Math.cos(angle) - x * Math.sin(angle)];
  };
  for (const by of [0, 0.3, -1.2, Math.PI / 2, 3]) {
    const view = roundWith(start, middle, axle(0.5), axle(0.5 + by));
    expect(view.by).toBeCloseTo(by, 9);
    for (const end of ['eye', 'target'] as const) stands(view[end], 0.5 + by).forEach((x, i) => expect(x).toBeCloseTo(stands(start[end], 0.5)[i], 6));
  }
  // Once all the way round in small steps, the view is where it began, and has gone round 360 degrees.
  let [view, went] = [start as View, 0];
  for (let i = 0; i < 144; i++) {
    const next = roundWith(view, middle, axle((2 * Math.PI * i) / 144), axle((2 * Math.PI * (i + 1)) / 144));
    [view, went] = [next, went + next.by];
  }
  expect(went).toBeCloseTo(2 * Math.PI, 9);
  view.eye.forEach((x, i) => expect(x).toBeCloseTo(start.eye[i], 6));
});

test('it counts the moves a page did not take in', async () => {
  const stuck: Page = { hub: async () => null, moveTo: async () => {}, takenIn: async () => false, turned: async () => null };
  expect((await leadRound(stuck, start, 2, 12)).late).toBe(12);
});

test('a wheel driven round a circle was driven its whole way, though it ends where it began', () => {
  const at = (angle: number, radius: number): Place => ({ middle: [radius * Math.cos(angle), 0, radius * Math.sin(angle)], axle: [Math.cos(angle), 0, Math.sin(angle)] });
  const steps = Array.from({ length: 145 }, (_, i) => i / 144);
  const circle = driven(steps.map((s) => at(2 * Math.PI * s, 100)));
  expect(circle.drove).toBeGreaterThan(2 * Math.PI * 100 * 0.999);
  expect(circle.round).toBeCloseTo(360, 6);
  // There and back is no way, and neither is a slide along its axle.
  expect(driven(steps.map((s) => at(Math.sin(2 * Math.PI * s), 100))).drove).toBeCloseTo(0, 6);
  expect(driven(steps.map((s) => ({ middle: [500 * s, 0, 0], axle: [1, 0, 0] }))).drove).toBeCloseTo(0, 6);
  // Straight on, it is the way from start to end.
  expect(driven(steps.map((s) => ({ middle: [0, 0, 500 * s], axle: [1, 0, 0] }))).drove).toBeCloseTo(500, 6);
});

test('a part that stays behind on a full circle is found, though the model ends beside it as it began', () => {
  // A model of three parts goes round a point 160 LDU to its side: the first goes with it, the second goes to and fro in it
  // by 18 LDU, as an engine's connecting rod does, and the third stays where it was.
  const about = new Vector3(160, 0, 0);
  const parts = [new Vector3(0, 0, 0), new Vector3(20, -50, 60), new Vector3(-40, -30, 100)];
  const stands = (angle: number): Stand => {
    const frame = new Matrix4().makeTranslation(about).multiply(new Matrix4().makeRotationY(angle)).multiply(new Matrix4().makeTranslation(about.clone().negate()));
    const rod = parts[1].clone().add(new Vector3(0, 0, 18 * Math.sin(10 * angle)));
    return { at: [parts[0].clone().applyMatrix4(frame), rod.applyMatrix4(frame), parts[2]].map((p) => p.toArray()), frame: frame.toArray() };
  };
  const run = Array.from({ length: 24 }, (_, i) => stands((2 * Math.PI * (i + 1)) / 24));
  const left = leftOnTheWay(stands(0), run);
  expect(left.map((l) => l.part)).toEqual([2]);
  expect(left[0].off).toBeCloseTo(left[0].way, 6);
  // By the end alone there is nothing to see.
  expect(leftOnTheWay(stands(0), run.slice(-1))).toEqual([]);
});

// Each of the 8275's tracks is geared to a motor of its own, which holds it while the other is turned: the model goes
// in a circle about the track that stands. The way from start to end is then the luck of where the turn stops.
const BULLDOZER = 'omr/8275-1 Motorized Bulldozer.mpd';
test.skipIf(!existsSync(BULLDOZER))('the 8275, one track turned until it has gone full circle, was driven all that way and ends where it began', async () => {
  const { mech, parts } = await loadModel(BULLDOZER, true);
  const kin = new Kinematics(mech);
  const wheel = 2612; // the left track's front wheel, as the locomotion test turns it
  const link = kin.parentLink(mech.bodyOf[wheel])!;
  const tread = kin.contactTreads.find((i) => mech.treads[i].body === mech.bodyOf[wheel])!;
  const place = (): Place => {
    // The wheel's own middle on its axle, over where its track touches the ground.
    const { point, dir } = kin.jointAxisNow(link.joint);
    const under = kin.contactPoint(tread)!;
    return { middle: point.clone().addScaledVector(dir, under.sub(point).dot(dir)).toArray(), axle: dir.toArray() };
  };
  // Its tracks run 320 LDU apart and its wheels roll on 47.5: a full circle is 2 pi x 320 / 47.5 radians of the wheel.
  const full = (2 * Math.PI * 320) / 47.5;
  kin.holdWhatTheDragDoesntNeed(mech.bodyOf[wheel], () => kin.jointMotion(link.joint) !== null, link.joint);
  const start = new Vector3().setFromMatrixPosition(kin.poses[0]);
  // Its parts as they stand, but for a track's links, which go round with the track. One of its body is said to stay where it was.
  const built = kin.poses.map((pose) => pose.clone().invert());
  const links = new Set(mech.loops.flatMap((loop) => loop.links));
  const own = parts.flatMap((_, i) => (mech.bodyOf[i] === 0 && !links.has(i) ? [i] : []));
  const stays = 5;
  const stand = (): Stand => ({
    at: own.map((i, k) => {
      const place = new Vector3().setFromMatrixPosition(parts[i].matrix);
      return (k === stays ? place : place.applyMatrix4(kin.poses[0].clone().multiply(built[0]))).toArray();
    }),
    frame: kin.poses[0].toArray(),
  });
  const run = [stand()];
  const places = [place()];
  let half = 0;
  const steps = 400;
  for (let i = 1; i <= steps; i++) {
    kin.turnJoint(link.joint, full / steps, () => true);
    places.push(place());
    if (i % 16 === 0) run.push(stand());
    if (i === steps / 2) half = new Vector3().setFromMatrixPosition(kin.poses[0]).distanceTo(start);
  }
  const least = 2 * Math.PI * 47.5; // one turn of the wheel, which way (b) asks for
  expect(half).toBeGreaterThan(least); // the old measure passes it half way round
  expect(new Vector3().setFromMatrixPosition(kin.poses[0]).distanceTo(start)).toBeLessThan(least); // and fails it here
  const way = driven(places);
  expect(way.drove).toBeGreaterThan(0.95 * full * 47.5);
  expect(way.round).toBeGreaterThan(350);
  expect(way.round).toBeLessThan(370);
  // The part that stayed is found on the way; at the end the model stands beside it nearly as it began.
  expect(leftOnTheWay(run[0], run.slice(1)).map((left) => left.part)).toEqual([stays]);
  expect(leftOnTheWay(run[0], run.slice(-1))).toEqual([]);
}, 240_000);
