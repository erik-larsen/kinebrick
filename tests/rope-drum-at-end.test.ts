import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import type { StringLine } from '../src/mechanism.ts';

// A rope with circles (its pulleys) whose turns round its drum are drawn by plain points at its
// far end (findStrings in src/inference/strings.ts): the 42042 Crawler Crane draws both its ropes
// so, from the far end, over the pulleys, to twenty turns across the winch's shaft, 15 LDU out.
// The points of a string's circles, as against the holes it runs through.
const wheels = (s: StringLine) => s.pulleys.map((w) => w.point).filter((k) => s.path.points[k].radius > 0);

describe("a rope's drum at its far end", () => {
  const crane = 'omr/42042-1 Crawler Crane.mpd';
  it.skipIf(!existsSync(crane))("winds the 42042 Crawler Crane's grab rope on its hoist shaft, and its boom rope on the boom's winch", async () => {
    const { mech } = await loadModel(crane, true);
    expect(mech.strings.length).toBe(2);
    const [boom, grab] = mech.strings;
    // The grab's: wound on the body of the hoist shaft p719, 15 LDU out; the 41 points of its turns
    // give way to one circle; the grab's body (with p1315) hangs on it; tied at the grab's top.
    expect(grab.drum?.body).toBe(mech.bodyOf[719]);
    expect(grab.drum?.point).toBe(0);
    expect(grab.path.points.length).toBe(9);
    expect(grab.path.points[0].circle).toBe(true);
    expect(grab.path.points[0].radius).toBeCloseTo(15, 0);
    expect(grab.start).toBeNull();
    expect(grab.hook?.body).toBe(mech.bodyOf[1315]);
    expect(grab.end.body).toBe(mech.bodyOf[1312]);
    // Three circles, and the hole in the grab's own top its end runs through.
    expect(wheels(grab)).toEqual([1, 2, 4]);
    expect(grab.pulleys.length).toBe(4);
    // The path as drawn is kept as its piece, for whoever draws it: 49 points.
    expect(grab.pieces?.length).toBe(1);
    expect(grab.pieces?.[0].points.length).toBe(49);
    // The boom's: wound on the body of the winch's shaft p746, over two pulleys on the A-frame (p898, p900)
    // and a guide between them, and round the two side by side in the block at the end of the boom's
    // links (p1303, p1304 in p1300). Nothing hangs on it.
    const frame = mech.bodyOf[901];
    const block = mech.bodyOf[1300];
    expect(boom.drum?.body).toBe(mech.bodyOf[746]);
    expect(boom.hook).toBeNull();
    expect(boom.pulleys.slice(0, 5).map((w) => [w.body, w.mount])).toEqual([
      [mech.bodyOf[898], frame], [mech.bodyOf[1303], block], [frame, frame], [mech.bodyOf[1304], block], [mech.bodyOf[900], frame],
    ]);
    expect(boom.end.body).toBe(frame);
  });
  // Four lengths of rope between the A-frame and the block: the block goes a quarter of the rope wound in,
  // and pulls the boom up by its links. With the A-frame's pulleys taken as guides, or the block for a
  // wheel, the pulleys or the block turned instead and the boom stood (24 December 2026).
  it.skipIf(!existsSync(crane))("raises the 42042 Crawler Crane's boom by its tackle of four lengths", async () => {
    const { mech, kin } = await loadModel(crane, true);
    const boom = mech.bodyOf[906];
    const angle = () => Math.atan2(kin.poses[boom].elements[6], kin.poses[boom].elements[5]);
    const start = angle();
    const wound = kin.turnJoint(kin.parentLink(mech.bodyOf[746])!.joint, 0.5);
    expect(Math.abs(wound)).toBeCloseTo(0.5, 6);
    const up = Math.abs(angle() - start);
    expect(up).toBeGreaterThan(0.004);
    expect(up).toBeLessThan(0.005);
  }, 60_000);
  // Its rope lifts the fork carriage over a pulley on the inner mast. It ends in two plain points where it is
  // tied to the outer mast's beam p516, which turns on a pin 14 LDU off: less than one turn round that pin, so
  // no drum. Read as one (24 December 2026), it held the mast and the forks.
  const forklift = 'omr/42079-1 Heavy Duty Forklift.mpd';
  it.skipIf(!existsSync(forklift))("reads no drum where the 42079 Forklift's rope is only tied to a beam", async () => {
    const { mech } = await loadModel(forklift, true);
    expect(mech.strings.map((s) => [s.drum, s.pieces])).toEqual([[null, undefined]]);
  });
  // Its rope is tied on the drum with a knot, then wound in four layers (10.5 to 19.5 LDU out) by
  // 170 plain points; three circles follow, at the boom's tip and the hook's block. It leaves the
  // drum from the outermost layer.
  const mobile = 'omr/42108-1 Mobile Crane.mpd';
  it.skipIf(!existsSync(mobile))("winds the 42108 Mobile Crane's rope on its drum from the outermost of its four layers", async () => {
    const { mech } = await loadModel(mobile, true);
    expect(mech.strings.length).toBe(1);
    const [rope] = mech.strings;
    expect(rope.drum?.body).toBe(mech.bodyOf[540]);
    expect(rope.path.points.length).toBe(21);
    expect(rope.path.points[0].radius).toBeCloseTo(19.5, 1);
    expect(rope.hook?.body).toBe(mech.bodyOf[1034]);
    expect(rope.end.body).toBe(mech.bodyOf[959]);
    // Three circles, and ten points in holes on its way: five in the boom's (p810), five in its tip's (p959).
    expect(wheels(rope)).toEqual([6, 9, 10]);
    expect(rope.pulleys.filter((w) => rope.path.points[w.point].radius === 0).map((w) => w.body)).toEqual([...Array(5).fill(mech.bodyOf[810]), ...Array(5).fill(mech.bodyOf[959])]);
    expect(rope.pieces?.[0].points.length).toBe(191);
  });
});
