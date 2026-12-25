// A rack ends where its gear's turn puts it, however large the steps: a steering rack that swings on its two
// arms (the 8808's), a round one (the 8832's), four that slip opposite ways on one shaft's gears (the 42108's),
// and two that slide on one gear shaft, sharing their slip (the 856's bucket). Before, they ended 0.11 to
// 3.4 LDU from where small steps took them. And an actuator behind a universal joint: the 42076's ramp stood
// 0.10 LDU open and 2.6 LDU off, its joint's ends compared a hair beside the pin its housing swings on.
import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

const CASES: [string, string, number, number, number, number][] = [
  // what, model, part turned, radians, large steps in degrees, how far something goes at least (LDU)
  ["the 8808's steering", 'omr/8808-1 Formula One Racer.mpd', 79, 2.04, 12, 20],
  ["the 8832's steering, on a round rack", 'omr/8832-1 Roadster.mpd', 51, -2.2, 12, 20],
  ["the 856's bucket, on two racks", 'models/856-Bulldozer.mpd', 51, 3, 18, 85],
  ["the 42108's steering, on four racks", 'omr/42108-1 Mobile Crane.mpd', 709, 2, 10, 25],
  ["the 42076's ramp, on two actuators", 'omr/42076-1 Hovercraft.mpd', 348, -2.9, 21, 35],
];

for (const [what, model, part, by, large, least] of CASES) {
  it.skipIf(!existsSync(model) || !existsSync('ldraw/parts'))(`${what} ends in the same place in large steps as in small`, async () => {
    const { mech, kin, parts } = await loadModel(model, model.startsWith('omr'));
    const body = mech.bodyOf[part];
    const { joint } = kin.parentLink(body)!;
    const start = kin.snapshot();
    const places = () => {
      const back = kin.poses[0].clone().invert();
      return parts.map((p, i) => new Vector3().setFromMatrixPosition(back.clone().multiply(kin.poses[mech.bodyOf[i]]).multiply(p.matrix)));
    };
    const built = places();
    const turned = (degrees: number) => {
      kin.restore(start);
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      const step = (degrees * Math.PI) / 180;
      let gone = 0;
      while (gone < Math.abs(by) - 1e-9) {
        const now = Math.min(step, Math.abs(by) - gone);
        expect(Math.abs(kin.turnJoint(joint, Math.sign(by) * now, undefined, step + 1e-9))).toBeCloseTo(now, 6);
        gone += now;
      }
      return places();
    };
    const small = turned(2);
    const big = turned(large);
    expect(Math.max(...small.map((p, i) => p.distanceTo(built[i])))).toBeGreaterThan(least);
    expect(Math.max(...small.map((p, i) => p.distanceTo(big[i])))).toBeLessThan(0.002);
    expect(kin.loopOpening().most).toBeLessThan(0.001);
  }, 120_000);
}
