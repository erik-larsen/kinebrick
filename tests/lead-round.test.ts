import { Ray, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { leadRound, type Page } from '../scripts/drags/lead.ts';
import { knobTurn } from '../src/turn.ts';

// A page with one wheel that rolls along the ground as it turns, owed its turn by the viewer's own rule (knobTurn).
// It works for one frame at a time, each `frameMs` long, and turns the wheel at most 0.2 radians in it. For its
// first `searchMs` it looks for the pins that hold the wheel, and takes no notice of the pointer meanwhile.
const RADIUS = 50;
function wheelPage(frameMs: number, searchMs = 0) {
  let [time, turned, owed] = [0, 0, 0];
  let last: [number, number] = [RADIUS, 0];
  const hub = (): [number, number] => [-turned * RADIUS, 0]; // it rolls the other way on the screen: y is up here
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
  };
  let moves = 1;
  return { page, turned: () => turned + owed };
}
const start = { centre: [0, 0] as [number, number], from: 0, radius: RADIUS };

test('a slow page turns the wheel as far as a fast one', async () => {
  const fast = wheelPage(1000 / 60);
  expect(await leadRound(fast.page, start, 2, 144)).toBe(0);
  expect(Math.abs(fast.turned())).toBeGreaterThan(4 * Math.PI * 0.9);
  for (const slow of [wheelPage(100), wheelPage(500), wheelPage(1000 / 60, 4000)]) {
    await leadRound(slow.page, start, 2, 144);
    expect(slow.turned()).toBeCloseTo(fast.turned(), 6);
  }
});

test('led by the clock, the slow page loses turns: the wheel it is told of stands where it was', async () => {
  const byClock = (page: Page): Page => ({ ...page, takenIn: async () => true });
  const fast = wheelPage(1000 / 60);
  await leadRound(fast.page, start, 2, 144);
  const searching = wheelPage(1000 / 60, 4000);
  await leadRound(byClock(searching.page), start, 2, 144);
  expect(searching.turned()).toBe(0);
  const slow = wheelPage(500);
  await leadRound(byClock(slow.page), start, 2, 144);
  expect(Math.abs(slow.turned() - fast.turned())).toBeGreaterThan(1);
});

test('it counts the moves a page did not take in', async () => {
  const stuck: Page = { hub: async () => null, moveTo: async () => {}, takenIn: async () => false };
  expect(await leadRound(stuck, start, 2, 12)).toBe(12);
});
