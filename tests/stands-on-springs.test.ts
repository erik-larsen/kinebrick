import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { aimJoint, holdForPush, pushStep, wayOnJoint } from '../src/push.ts';

// A suspension worked on a model that stands on the ground: its arm swings as the model sinks or rises on its
// springs, its tyres staying where they are (see Kinematics.standsOnSprings). Each stood still, or stopped after a
// few degrees. `freed`: the friction pins the function needs.
const turned = [
  { model: 'omr/8081-1 Extreme Cruiser.mpd', part: 199, way: -1, is: "the 8081's rear arm" },
  { model: 'omr/42039-1 24 Hours Race Car.mpd', part: 482, way: -1, is: "the 42039's rear arm, on play" },
];
const pushed = [
  { model: 'models/8448-Super Car.mpd', part: 259, freed: [258, 263, 269, 274], is: "the 8448's rear arm" },
  { model: 'omr/42125-1 Ferrari 488 GTE AF CORSE #51.mpd', part: 43, freed: [41, 42, 47, 48, 53, 55, 56, 58], is: "the 42125's rear arm" },
  { model: 'omr/9392-1 Quad Bike.mpd', part: 22, freed: [1], is: "the 9392's rear axle" },
  { model: 'omr/8810-1 Cafe Racer.mpd', part: 32, freed: [], is: "the 8810's rear arm" },
];

// Pushed 5 LDU, and the model hardly leans.
const level = [
  { model: 'omr/42107-1 Ducati Panigale V4 R.mpd', part: 262, is: "the 42107's rear arm" }, // laid the motorcycle down by 0.7 radian
  { model: 'omr/8110-1 Mercedes-Benz Unimog U 400.mpd', part: 608, is: "the 8110's rear axle" }, // refused after a step
];

async function standing(model: string, freed: number[], springsGive = true) {
  const loaded = await loadModel(model, model.startsWith('omr/'));
  const mech = freed.length ? loaded.read(loaded.parts, new Set(freed)).mech : loaded.mech;
  const kin = new Kinematics(mech, { lifted: false, springsGive });
  kin.scrub = loaded.kin.scrub;
  return { kin, mech, parts: loaded.parts };
}

// How far up or down the frame went, and the tyre that did most, since this was asked (LDU).
function watch(kin: Kinematics) {
  const heights = () => [[0, new Vector3()] as const, ...kin.contactTreads.map((i) => [kin.mech.treads[i].body, kin.mech.treads[i].center] as const)].map(([body, at]) => at.clone().applyMatrix4(kin.poses[body]).y);
  const from = heights();
  return () => {
    const [frame, ...tyres] = heights().map((y, i) => Math.abs(y - from[i]));
    return { frame, tyre: Math.max(...tyres) };
  };
}

describe('a suspension on the ground', () => {
  for (const { model, part, way, is } of turned) {
    const turn = async (springsGive: boolean) => {
      const { kin, mech } = await standing(model, [], springsGive);
      const body = mech.bodyOf[part];
      const { joint } = kin.parentLink(body)!;
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      const moved = watch(kin);
      let went = 0;
      for (let i = 0; i < 20 && Math.abs(went - (way * i) / 100) < 1e-6; i++) went += kin.turnJoint(joint, way / 100);
      return { went, ...moved() };
    };
    it.skipIf(!existsSync(model))(`${is} swings as the car moves on its springs`, async () => {
      const { went, frame, tyre } = await turn(true);
      expect(Math.abs(went)).toBeCloseTo(0.2, 6);
      expect(frame).toBeGreaterThan(5);
      expect(tyre).toBeLessThan(0.5);
      expect(Math.abs((await turn(false)).went)).toBeLessThan(0.1); // without it
    }, 120_000);
  }

  // The exact motion past a lock, taken on the suspension only where play goes the same way (see SAME_WAY).
  const arm = async (model: string, freed: number[], part: number, by: number, cutOnSprings: boolean) => {
    const { mech } = await standing(model, freed);
    const kin = new Kinematics(mech, { lifted: false, cutOnSprings });
    const body = mech.bodyOf[part];
    const { joint } = kin.parentLink(body)!;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    let went = 0;
    for (let step = by; Math.abs(went) < 0.6 && Math.abs(step) > Math.abs(by) / 2; went += step) step = kin.turnJoint(joint, by, () => kin.atLimit() === null);
    return Math.abs(went);
  };
  const car = 'omr/8880-1 Super Car.mpd';
  it.skipIf(!existsSync(car))("the 8880's arm goes on past a lock, in short steps and long", async () => {
    for (const by of [-0.01, -0.02]) {
      expect(await arm(car, [], 113, by, true)).toBeGreaterThan(0.38);
      expect(await arm(car, [], 113, by, false)).toBeLessThan(0.3); // on play, a spring comes to its end
    }
  }, 120_000);

  const sian = 'omr/42115-1 Lamborghini Sián (Sian) FKP 37.mpd';
  it.skipIf(!existsSync(sian))("the 42115's pushrod, which the exact motion would turn another way, goes on play", async () => {
    // With any exact motion taken it stopped at 0.13 radian.
    expect(await arm(sian, [137, 144, 162, 165, 171, 172, 934, 935, 936, 937], 845, 0.01, true)).toBeGreaterThan(0.25);
  }, 240_000);

  for (const { model, part, freed, is } of pushed) {
    const push = async (way: number, springsGive: boolean) => {
      const { kin, mech, parts } = await standing(model, freed, springsGive);
      const body = mech.bodyOf[part];
      const grab = new Vector3().setFromMatrixPosition(parts[part].matrix);
      const now = () => grab.clone().applyMatrix4(kin.poses[body]);
      const against = () => now().applyMatrix4(kin.poses[0].clone().invert());
      const aimed = aimJoint(kin, body, now());
      const aim = aimed >= 0 ? aimed : undefined;
      holdForPush(kin, body, grab, true);
      const moved = watch(kin);
      let steps = 0;
      for (; steps < 20; steps++) {
        const dir = (wayOnJoint(kin, body, now(), aim) ?? new Vector3(0, 1, 0)).multiplyScalar(way);
        if (pushStep(kin, body, grab, dir, 0.5) !== 'moved') break;
      }
      return { steps, went: against().distanceTo(grab), ...moved() };
    };
    it.skipIf(!existsSync(model))(`${is}, pushed, goes as the car moves on its springs`, async () => {
      for (const way of [1, -1]) {
        const { steps, went, tyre } = await push(way, true);
        expect(steps).toBe(20);
        expect(went).toBeGreaterThan(8);
        expect(tyre).toBeLessThan(0.5);
      }
      // Without it the push stops, or the whole model goes and the part stands still on its frame (the 8810).
      const { steps, went } = await push(1, false);
      expect(steps < 15 || went < 1).toBe(true);
    }, 120_000);
  }

  for (const { model, part, is } of level) {
    it.skipIf(!existsSync(model))(`${is}, pushed, leaves the model upright`, async () => {
      for (const way of [1, -1]) {
        const { kin, mech, parts } = await standing(model, []);
        const body = mech.bodyOf[part];
        const grab = new Vector3().setFromMatrixPosition(parts[part].matrix);
        const now = () => grab.clone().applyMatrix4(kin.poses[body]);
        holdForPush(kin, body, grab, true);
        for (let i = 0; i < 10; i++) {
          const dir = (wayOnJoint(kin, body, now()) ?? new Vector3(0, 1, 0)).multiplyScalar(way);
          expect(pushStep(kin, body, grab, dir, 0.5)).toBe('moved');
        }
        expect(now().applyMatrix4(kin.poses[0].clone().invert()).distanceTo(grab)).toBeGreaterThan(4);
        expect(new Quaternion().setFromRotationMatrix(kin.poses[0]).angleTo(new Quaternion())).toBeLessThan(0.05);
      }
    }, 240_000);
  }
});
