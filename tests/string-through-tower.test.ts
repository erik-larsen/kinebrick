import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { stringLayout } from '../src/paths.ts';

// The 8074's string: from its drum in the tower, up through the turntable, over the jib, down round
// the pulley in its hook. Read from the OMR file, which a checkout on GitHub does not have.
const FILE = 'omr/8074-1 Universal Set with Flex System.mpd';
describe.skipIf(!existsSync(FILE) || !existsSync('ldraw/parts/32012.dat'))("the 8074's string", () => {
  it('is wound on its drum, hangs its hook, and leaves the tower through the turntable', async () => {
    const { mech, kin } = await loadModel(FILE, true);
    expect(mech.strings.length).toBe(1);
    const s = mech.strings[0];
    expect(s.drum?.body).toBe(mech.bodyOf[32]);
    expect(s.hook?.body).toBe(mech.bodyOf[233]); // the hook, not the pulley p231 that turns in it
    // It slides over the jib's pivot axle, which it can't turn.
    expect(s.pulleys.filter((w) => w.joint >= 0).map((w) => w.body)).toEqual([mech.bodyOf[231]]);

    // Slewed a radian with the drum still, the hook keeps its height.
    const drum = kin.parentLink(s.drum!.mount)!.joint;
    const before = kin.poses[s.hook!.body].clone();
    const middle = s.path.points[s.pulleys[s.hook!.pulley].point].center;
    const height = middle.clone().applyMatrix4(before).y;
    expect(Math.abs(kin.turnJoint(drum, 1))).toBeCloseTo(1, 6);
    expect(Math.abs(middle.clone().applyMatrix4(kin.poses[s.hook!.body]).y - height)).toBeLessThan(0.01);

    // Drawn whole, from the drum: the stretch in the tower too.
    const start = s.path.points[0];
    expect(kin.stringPoints(0)[0].distanceTo(start.center.clone().applyMatrix4(kin.poses[s.drum!.mount]))).toBeLessThan(start.radius + 1);
  }, 300_000);
});

// The 8258 Crane Truck's string ends in a small loop round its hook's eye: a knot, no pulley. Its hook hangs
// on one length of string and goes as far as the reel winds, 12.7 LDU a radian.
const TRUCK = 'omr/8258-1 Crane Truck.mpd';
describe.skipIf(!existsSync(TRUCK) || !existsSync('ldraw/parts/32012.dat'))("the 8258's string", () => {
  it('is tied to its hook, not reeved through it', async () => {
    const { mech } = await loadModel(TRUCK, true);
    const [s] = mech.strings;
    expect(s.hook?.body).toBe(mech.bodyOf[3933]); // the eye the string is tied to; the hook hangs in it
    expect(s.end.body).toBe(s.hook?.body);
    expect(s.hook?.pulley).toBe(s.pulleys.length);
  }, 300_000);
});

describe("a string's layout", () => {
  const axis = new Vector3(0, 0, 1);
  const over = (y: number, near?: number) => stringLayout([
    { center: new Vector3(-100, 0, 0), radius: 0, turn: 1 },
    { center: new Vector3(0, y, 0), radius: 10, turn: -1, near },
    { center: new Vector3(100, 0, 0), radius: 0, turn: 1 },
  ], axis).length;
  it('goes no whole turn round a pulley it comes just off', () => {
    // The pulley's top at 0.01 above the straight run, then as far below it.
    expect(over(-9.99)).toBeCloseTo(200, 1);
    expect(over(-10.01)).toBeCloseTo(200, 1);
  });
  it('stays within half a turn of how it was built, from one step to the next', () => {
    // Up and down through a wrap of 0, and with nearly a whole turn as built.
    for (const near of [0.04, 5.43]) {
      const lengths = [-9.6, -9.8, -10, -10.2, -10.4].map((y) => over(y, near));
      for (let k = 1; k < lengths.length; k++) expect(Math.abs(lengths[k] - lengths[k - 1])).toBeLessThan(0.1);
    }
  });
  it('begins after the circles inside', () => {
    const all = [
      { center: new Vector3(0, 0, 50), radius: 8, turn: 1, inside: true },
      { center: new Vector3(0, 0, 0), radius: 0, turn: 1 },
      { center: new Vector3(30, 40, 0), radius: 0, turn: 1 },
    ];
    const { length, upTo } = stringLayout(all, axis);
    expect(length).toBeCloseTo(50, 9);
    expect(upTo.map((x) => Math.round(x))).toEqual([0, 0, 50]);
  });
});
