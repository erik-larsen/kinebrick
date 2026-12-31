// The 9396's lever p253 tilts the four blades of its main rotor. Its rotors are then loose in their gears, unless one
// of the selector levers is over, and from some angles of the main rotor, closing the loops after a step of the lever
// turned the whole idle train, the tail rotor by up to 45 degrees, however small the step. The step was refused as past
// a dead point. A drag then holds those parts and goes on; a motor's frame, with one more try only, spent it on the
// same step again, both ways, and Play stopped with "it's jammed" wherever the lever stood (gate 764, 30 December 2026).

import { existsSync } from 'node:fs';
import type { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { firstStepsViewer, rowOf } from '../scripts/first-steps-viewer.ts';
import { shiftOrTurnFirstSteps } from '../src/first-steps.ts';
import { runSteps } from '../src/pieces.ts';

const row = existsSync('ldraw/parts') ? rowOf('9396-1', 1) : null;
const [KNOB, SELECTOR, LEVER, TAIL] = [367, 1425, 253, 1337];
const FRAME_TURN = Math.PI / 12; // the most of a motor's step

describe('a motor whose steps turn a part that is to stand still, as the loops close', () => {
  it.skipIf(!row || !existsSync(row.file))("goes on both ways with the 9396's lever, wherever its rotors were left", async () => {
    const k = await firstStepsViewer(row!);
    const work = (by: number) => runSteps(shiftOrTurnFirstSteps(k, SELECTOR, by, null, Infinity));
    const stopped = () => !k.setup.blockedBy();
    let knob = 0;
    // The knob's angles that left the rotors where Play stopped, and one (-6.33) where it did not.
    for (const to of [-0.47, -6.33, -9.05, -12.67]) {
      work(0.3);
      runSteps(k.interaction.turnPartSteps(KNOB, (to - knob) * k.interaction.turnSense(KNOB, k.setup.camera.position), k.setup.camera.position, Infinity));
      knob = to;
      work(0);
      const kin = k.kin;
      const body = k.mech.bodyOf[LEVER];
      const { joint } = kin.parentLink(body)!;
      const hold = () => kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      const parked = kin.snapshot();
      hold();
      expect(kin.turnJoint(joint, -0.33, stopped)).toBeCloseTo(-0.33, 6);
      kin.letGoAfterDrag();
      const at = kin.snapshot();
      const tail = (): Matrix4 => k.matrices()[TAIL];
      const stood = tail().elements.slice();
      // Two sizes of step, towards the two ends of those that turned the rotors (0.0016 to 0.0125).
      for (const by of [0.00873, -0.00873, 0.0022, -0.0022]) {
        kin.restore(at);
        hold();
        kin.triesLeft = 1; // as in a motor's frame under way
        expect(kin.turnJoint(joint, by, stopped, FRAME_TURN), `the knob at ${to}, the lever by ${by}`).toBeCloseTo(by, 9);
        kin.triesLeft = null;
        kin.letGoAfterDrag();
        expect(Math.max(...tail().elements.map((x, i) => Math.abs(x - stood[i])))).toBeLessThan(0.05);
      }
      kin.restore(parked);
    }
  }, 120_000);
});
