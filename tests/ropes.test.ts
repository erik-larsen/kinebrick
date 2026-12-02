import { existsSync, readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { PlacedPath } from '../src/ldr.ts';
import { guidesOf, hangsAt, ropesOf } from '../src/inference/ropes.ts';
import { loadModel } from '../scripts/load-model.ts';

const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));

// A rope drawn as LDCad draws one: an open path of points with no circle, its radius from its
// segments (see pathOf in ldr.ts).
const rope = (...points: [number, number, number][]): PlacedPath => ({
  looped: false,
  skin: 'ldclqropeseg.dat',
  radius: 1.5,
  points: points.map((p) => ({ circle: false, center: new Vector3(...p), axis: new Vector3(0, 0, 1), radius: 0, turn: 1 })),
});

// Ropes drawn with no wind round a drum (decision 466, R1): joined, and read from their ends.
describe('ropes drawn with no wind round a drum', () => {
  it('joins two pieces whose ends meet, the far end of one to the near end of the other', () => {
    const [joined] = ropesOf([rope([0, 0, 0], [100, 0, 0]), rope([200, 50, 0], [101, 1, 0])], roles);
    expect(joined.pieces.length).toBe(2);
    expect(joined.path.points.map((p) => p.center.toArray())).toEqual([
      [0, 0, 0],
      [100, 0, 0],
      [200, 50, 0],
    ]);
  });

  it('leaves a rope out where its pieces meet at nothing: no guide there', () => {
    const [joined] = ropesOf([rope([0, 0, 0], [100, 0, 0]), rope([100, 0, 0], [200, 0, 0])], roles);
    expect(guidesOf(joined, [])).toBeNull();
  });

  it('leaves three ends meeting at one point unjoined: a knot, where each rope ends', () => {
    const ropes = ropesOf([rope([0, 0, 0], [50, 0, 0]), rope([50, 0, 0], [50, 50, 0]), rope([50, 0, 0], [100, 0, 0])], roles);
    expect(ropes.map((r) => r.pieces.length)).toEqual([1, 1, 1]);
  });

  it('takes only ropes: a hose or a cable, or a rope with a circle point, is read as before', () => {
    const withCircle = rope([0, 0, 0], [100, 0, 0]);
    withCircle.points[0].circle = true;
    expect(ropesOf([{ ...rope([0, 0, 0], [100, 0, 0]), skin: '166.dat' }, withCircle], roles)).toEqual([]);
  });

  it('hangs from the first point 20 LDU back outside the hook, stepping over the loop through its eye', () => {
    // Down past the hook's eye and back up into it (the hook's shape: y from 90 to 125; LDraw's y
    // points down).
    const points = rope([0, 0, 0], [0, 70, 0], [10, 120, 0], [0, 95, 0]).points;
    const inHook = (p: Vector3) => p.y >= 90 && p.y <= 125;
    expect(hangsAt(points, inHook)).toBe(true);
    expect(hangsAt(points, () => false)).toBe(false);
  });
});

describe('the ropes of the sets, read from their ends', () => {
  const crane = 'omr/8270-1 Rough Terrain Crane.mpd';
  const rescue = 'omr/8856-1 Whirlwind Rescue.mpd';
  const tow = 'omr/42070-1 6x6 All Terrain Tow Truck.mpd';

  it.skipIf(!existsSync(crane))("8270: the rope in two pieces through the boom tip, wound on the drum's 2585, its hook p57 hanging", async () => {
    const { mech } = await loadModel(crane, true);
    const read = mech.strings.filter((s) => s.pieces);
    expect(read.length).toBe(1);
    expect(read[0].pieces!.length).toBe(2);
    expect(read[0].drum!.body).toBe(mech.bodyOf[34]);
    // R1b: through the hole of the boom tip's cross block p54, a guide on the boom.
    expect(read[0].pulleys.map((w) => [w.body, w.joint])).toEqual([[mech.bodyOf[54], -1]]);
    expect(read[0].hook!.body).toBe(mech.bodyOf[57]);
    expect(mech.loose).not.toContain(57);
  });

  it.skipIf(!existsSync(rescue))('8856: the winch rope wound on the bush 4265a, the hook 70278 p468 hanging', async () => {
    const { mech } = await loadModel(rescue, true);
    const read = mech.strings.filter((s) => s.pieces);
    expect(read.length).toBe(1);
    expect(read[0].drum!.body).toBe(mech.bodyOf[195]);
    expect(read[0].hook!.body).toBe(mech.bodyOf[468]);
  });

  it.skipIf(!existsSync(tow))('42070: the rope tied to the boom at its far end is left out, as it would hold the drum', async () => {
    const { mech } = await loadModel(tow, true);
    expect(mech.strings.filter((s) => s.pieces)).toEqual([]);
  });
});
