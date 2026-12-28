import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import type { PlacedPath } from '../src/ldr.ts';
import type { Joint, LoopWheel, StringLine } from '../src/mechanism.ts';
import { stringsWithSlides } from '../src/inference/strings.ts';

const Z = new Vector3(0, 0, 1);
// A drum of radius 10 at the origin (body 1 in the frame), a hole of the frame, a pulley (body 2) and the end.
const joint = (body: number, slides: boolean): Joint =>
  ({ kind: slides ? 'slide' : 'revolute', bodyA: 0, bodyB: body, from: new Vector3(), to: Z.clone(), stiff: false, ...(slides ? { turns: true, asked: true } : {}) }) as Joint;
const circle = (x: number, radius: number) => ({ center: new Vector3(x, 0, 0), axis: Z, radius, turn: 1, circle: true });
const path = { points: [circle(0, 10), circle(50, 0), circle(100, 8), circle(200, 0)] } as unknown as PlacedPath;
const hole: LoopWheel = { body: 0, joint: -1, mount: 0, point: 1 };
const pulley: LoopWheel = { body: 2, joint: 1, mount: 0, point: 2 };
const string = (pulleys: LoopWheel[]): StringLine => ({ path, drum: { body: 1, joint: 0, mount: 0, point: 0 }, start: null, pulleys, end: { body: 3, at: new Vector3(200, 0, 0) }, hook: { body: 3, pulley: pulleys.length } });

describe('the strings of a model with parts asked to slide', () => {
  it('are found with the joints as they were before', () => {
    const joints = [joint(1, false), joint(2, true)];
    let kinds: string[] = [];
    const [s] = stringsWithSlides(joints, (read) => {
      kinds = read.map((j) => j.kind);
      return [string([pulley])];
    });
    expect(kinds).toEqual(['revolute', 'revolute']);
    expect(joints[1].kind).toBe('slide');
    expect(s.drum?.joint).toBe(0);
    expect(s.pulleys).toEqual([pulley]);
  });

  it('are read as ever where none is asked', () => {
    const joints = [joint(1, false), joint(2, false)];
    const found = [string([pulley])];
    expect(stringsWithSlides(joints, (read) => (read === joints ? found : []))).toBe(found);
  });

  it('are tied where they leave a slid drum', () => {
    const [s] = stringsWithSlides([joint(1, true), joint(2, false)], () => [string([pulley])]);
    expect(s.drum).toBeNull();
    expect(s.start?.body).toBe(0);
    expect(s.start?.at.length()).toBeCloseTo(10, 9);
    expect(s.pulleys).toEqual([pulley]);
    expect(s.hook).toEqual({ body: 3, pulley: 1 });
  });

  it('are tied at the hole they go on through, or hang from a guide where they leave the drum', () => {
    const slid = [joint(1, true), joint(2, false)];
    const [through] = stringsWithSlides(slid, () => [string([hole, pulley])]);
    expect(through.start?.at).toEqual(new Vector3(50, 0, 0));
    expect(through.pulleys).toEqual([pulley]);
    expect(through.hook?.pulley).toBe(1);
    // The stretch from the drum to the hole goes on being drawn, from the drum's rim.
    expect(through.before?.[0].length()).toBeCloseTo(10, 9);
    expect(through.before?.at(-1)?.distanceTo(new Vector3(50, 0, 0))).toBeCloseTo(0, 9);
    const [straight] = stringsWithSlides(slid, () => [string([])]);
    expect(straight.pulleys).toEqual([{ body: 0, joint: -1, mount: 0, point: 0 }]);
    expect(straight.path.points[0].radius).toBe(0);
    expect(straight.pieces).toEqual([path]);
    expect(straight.hook?.pulley).toBe(1);
  });
});

// How far a rope's hook goes as the axle that `turned` is on turns half a radian, with `slid` asked to slide or not.
async function hookGoes(file: string, slid: number, turned: number) {
  const loaded = await loadModel(file, file.startsWith('omr/'));
  return [new Set<number>(), new Set([slid])].map((asked) => {
    const { mech } = loaded.read(loaded.parts, new Set(), asked);
    const kin = new Kinematics(mech);
    const [s] = mech.strings;
    const body = s.hook!.body;
    const at = s.path.points[s.pulleys[s.hook!.pulley]?.point ?? s.path.points.length - 1].center;
    expect(Math.abs(kin.turnJoint(kin.parentLink(mech.bodyOf[turned])!.joint, 0.5))).toBeCloseTo(0.5, 3);
    return { slid: mech.slid ?? [], pulleys: s.pulleys.length, drum: s.drum !== null, by: at.clone().applyMatrix4(kin.poses[body]).sub(at) };
  });
}

describe('a crane whose rope runs over a part asked to slide', () => {
  // Its winch's axle (p313) pulled: the boom's crank (p272) lowers the hook with the boom all the same.
  it("the 855's hook goes with its boom", async () => {
    const [before, after] = await hookGoes('models/855-Mobile Crane.mpd', 313, 272);
    expect(after.slid).toEqual([313]);
    expect([before.drum, after.drum]).toEqual([true, false]);
    expect(after.pulleys).toBe(before.pulleys);
    expect(before.by.length()).toBeGreaterThan(3);
    expect(after.by.distanceTo(before.by)).toBeLessThan(0.05);
  }, 300_000);

  // One of its thirteen pulleys (p1038) pulled: the winch's knob (p1195) raises the hook all the same.
  const FILE = 'omr/42108-1 Mobile Crane.mpd';
  it.skipIf(!existsSync(FILE) || !existsSync('ldraw/parts'))("the 42108's rope keeps its thirteen pulleys", async () => {
    const [before, after] = await hookGoes(FILE, 1038, 1195);
    expect(after.slid).toEqual([1038]);
    expect([before.pulleys, after.pulleys]).toEqual([13, 13]);
    expect(after.drum).toBe(true);
    expect(before.by.length()).toBeGreaterThan(10);
    expect(after.by.distanceTo(before.by)).toBeLessThan(0.05);
  }, 300_000);

  // Its winch's axle (p88) pulled: the rope is drawn from the drum up through the turntable as before.
  const TOWER = 'omr/8074-1 Universal Set with Flex System.mpd';
  it.skipIf(!existsSync(TOWER) || !existsSync('ldraw/parts'))("the 8074's rope is drawn whole", async () => {
    const loaded = await loadModel(TOWER, true);
    const [before, after] = [new Set<number>(), new Set([88])].map((asked) => {
      const { mech } = loaded.read(loaded.parts, new Set(), asked);
      return { slid: mech.slid ?? [], drum: mech.strings[0].drum !== null, points: new Kinematics(mech).stringPoints(0) };
    });
    expect(after.slid).toEqual([88]);
    expect([before.drum, after.drum]).toEqual([true, false]);
    expect(after.points.length).toBe(before.points.length);
    after.points.forEach((p, i) => expect(p.distanceTo(before.points[i])).toBeLessThan(0.01));
  }, 300_000);
});
