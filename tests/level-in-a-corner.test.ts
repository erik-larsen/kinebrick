// A steered model rolled round a corner keeps its tyres on the ground and its wheels steered as they
// are (see `level` in Kinematics.freeMotionsOf). The solver traded a little lift of the tyres for less
// scrub: rocking axles twisted against the frame at every step, and on the 8261 Rally Truck that
// steered the front wheels, the knob standing still.
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

const SETS = [
  { model: 'omr/8261-1 Rally Truck.mpd', knob: 131, by: 40, wheel: 190, steered: [66, 67] },
  // Its front axle rocks too, without steering: its tyres stood up to 22 LDU off the ground.
  { model: 'omr/851-1 Tractor.mpd', knob: 67, by: 40, wheel: 10, steered: [] },
  // The shaft held as its steering's input (p586) leaves the steering free: a wheel rolled one way took
  // the knob to its end, and a tyre 8.75 LDU off the ground (see holdSteeringLeftFree).
  { model: 'omr/42080-1 Forest Machine.mpd', knob: 574, by: 60, wheel: 597, steered: [574] },
];

describe('a steered model rolled round a corner', () => {
  for (const { model, knob, by, wheel, steered } of SETS) {
    it.skipIf(!existsSync(model))(`${model.slice(4)}: no tyre leaves the ground and no wheel steers`, async () => {
      const loaded = await loadModel(model, true);
      const { mech } = loaded;
      for (const way of [1, -1]) {
        const kin = new Kinematics(mech, { lifted: false });
        kin.scrub = loaded.kin.scrub;
        const turn = (part: number, angle: number) => {
          const body = mech.bodyOf[part];
          const joint = kin.parentLink(body)!.joint;
          kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
          let went = 0;
          while (Math.abs(angle - went) > 1e-9) {
            const step = kin.turnJoint(joint, Math.sign(angle) * Math.min(0.05, Math.abs(angle - went)));
            went += step;
            if (step === 0) break;
          }
          kin.letGoAfterDrag();
          return went;
        };
        const angles = () => steered.map((part) => kin.jointAngles[kin.parentLink(mech.bodyOf[part])!.joint]);
        const off = () => Math.max(...kin.contactTreads.map((t) => Math.abs(kin.contactPoint(t)!.y - kin['contactHeights'][t])));
        expect(Math.abs(turn(knob, (by * Math.PI) / 180))).toBeGreaterThan(0.3);
        const before = angles();
        for (const a of before) expect(Math.abs(a)).toBeGreaterThan(0.3);
        expect(Math.abs(turn(wheel, way * 6))).toBeCloseTo(6, 6);
        angles().forEach((a, i) => expect(a).toBeCloseTo(before[i], 4));
        expect(off()).toBeLessThan(0.5);
      }
    }, 120_000);
  }
});
