import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs } from '../src/collisions.ts';
import { rampSpeed } from '../src/feel.ts';
import { motorSteps } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';
import { neverStops } from '../src/mechanism.ts';

// A control that works the steering through links steers (Kinematics.linkedToSteering, the orchestrator's
// ruling of 2026-12-19): the 42022 Hot Rod's knob (p177), whose steering was kept still, swung a loose arm
// (p219) instead, and its Play stalled on the first frame in half its starts, by the length of the frame.
// Needs the library in ldraw/ and the models in omr/.
const hotRod = 'omr/42022-1 Hot Rod.mpd';
const loader = 'omr/42004-1 Mini Backhoe.mpd';
const ready = existsSync('ldraw/parts');

describe('steering worked through links', () => {
  it.skipIf(!ready || !existsSync(hotRod))("the 42022's knob turns its knuckles, not the loose arm on one, and no start of its Play stalls", async () => {
    const { mech, parts } = await loadModel(hotRod, true);
    const b = mech.bodyOf[177];
    const first = new Kinematics(mech, { lifted: true });
    const joint = first.parentLink(b)!.joint;
    const on = (part: number) => first.parentLink(mech.bodyOf[part])!.joint;
    first.holdWhatTheDragDoesntNeed(b, () => first.jointMotion(joint) !== null, joint);
    const z = first.jointMotion(joint)!;
    const rate = (j: number) => Math.abs(first.jointRate(z, j) / first.jointRate(z, joint));
    expect(rate(on(206))).toBeGreaterThan(0.5);
    expect(rate(on(219))).toBeLessThan(0.1);

    // The motor's first frames, as interaction.ts makes them, with the viewer's collision test.
    const shapes = await partShapes(hotRod);
    const built = parts.map((p) => p.matrix);
    const connected = connectedPairs(mech);
    const collisions = new Collisions(parts.map((p, i) => (p.path || p.flexible ? [] : shapes[i].shape)), mech.bodyOf, connected, built);
    for (const key of collisions.faceToFace(mech, built).keys()) connected.add(key);
    collisions.watch(mech.bodyOf, connected, built);
    collisions.ignored = neverStops(mech);
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const stalled: string[] = [];
    for (let start = 0; start < 60; start++) {
      const way = start % 2 ? -1 : 1;
      const kin = new Kinematics(mech, { lifted: true });
      kin.holdWhatTheDragDoesntNeed(b, () => kin.jointMotion(joint) !== null, joint);
      let pace = 0;
      for (let frame = 0; frame < 6; frame++) {
        const seconds = random() < 0.9 ? 0.012 + 0.01 * random() : 0.022 + 0.03 * random();
        pace = rampSpeed(pace, 1, seconds, 1);
        const { angle, maxStep } = motorSteps(way * 2 * Math.PI * seconds * pace, null);
        // The steering's own end, where p61 meets p202, lies at 0.3025 radian whatever the steps' length.
        if (kin.jointAngles[joint] + angle > 0.29) break;
        const went = kin.turnJoint(joint, angle, () => collisions.check(parts.map((p, i) => p.matrix.clone().premultiply(kin.poses[mech.bodyOf[i]]))) === null, maxStep);
        if (Math.abs(went - angle) > 1e-9) {
          stalled.push(`start ${start}, frame ${frame}: ${went} of ${angle}`);
          break;
        }
      }
    }
    expect(stalled).toEqual([]);
  }, 300_000);
  it.skipIf(!ready || !existsSync(loader))("the 42004's exhaust stack, joined by links to its articulated frame, doesn't work the steering", async () => {
    const { mech } = await loadModel(loader, true);
    const kin = new Kinematics(mech, { lifted: false });
    const b = mech.bodyOf[40];
    expect(kin.steeringBodies().size).toBeGreaterThan(0);
    expect(kin.linkedToSteering(b, kin.steeringBodies())).toBe(false);
  }, 120_000);
});
