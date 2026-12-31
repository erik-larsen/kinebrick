// A row that turns its own control in a first step, played again after another row has worked that control
// (leaveSteps and ownStep in src/row-settings.ts). The 42068's knob p309 raises the boom, and with its lever p327 over
// it slews it (function 8); function 3 raises and lowers the boom with the same knob. Played 8, 3, 8, the boom was
// taken as raised still: lowered by row 3 in between, it slewed by 2 degrees, between its uprights.

import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { firstStepsViewer, rowOf } from '../scripts/first-steps-viewer.ts';
import { BACK_TURN, shiftOrTurnFirstSteps, standsAsBuilt } from '../src/first-steps.ts';
import { runSteps } from '../src/pieces.ts';
import { leaveSteps, ownStep, type StepDone } from '../src/row-settings.ts';

const row = existsSync('ldraw/parts') ? rowOf('42068-1', 8) : null;
const [KNOB, LEVER] = [309, 327];
const BOOM = [968, 1003]; // two parts of the boom, 377 LDU apart

describe("a row that turns its own control first, played again after another row has worked it", () => {
  it.skipIf(!row || !existsSync(row.file))('raises the 42068\'s boom again to where it was, wherever row 3 left it', async () => {
    const k = await firstStepsViewer(row!);
    const work = (part: number, by: number) => runSteps(shiftOrTurnFirstSteps(k, part, by, null, Infinity));
    // The motor's turns, the way the joint counts, until something stops it: how far it went.
    const motor = (by: number) => {
      const from = standsAsBuilt(k, KNOB);
      runSteps(k.interaction.turnPartSteps(KNOB, by * k.interaction.turnSense(KNOB, k.setup.camera.position), k.setup.camera.position, Infinity));
      return standsAsBuilt(k, KNOB) - from;
    };
    const boom = () => {
      const [a, b] = BOOM.map((i) => new Vector3().setFromMatrixPosition(k.matrices()[i]));
      const line = b.sub(a).normalize();
      return { up: (Math.asin(-line.y) * 180) / Math.PI, head: (Math.atan2(line.x, line.z) * 180) / Math.PI };
    };
    const built = boom().up;
    // As the card plays them: row 8's three steps, and what is kept of the knob's (see `step` in src/main.ts).
    const steps: StepDone[] = [];
    const row8 = () => {
      for (const { part, by } of k.steps) {
        const before = steps.find((s) => s.control === part);
        const to = part === KNOB ? ownStep(by, before, standsAsBuilt(k, KNOB), BACK_TURN) : by;
        if (to !== null) work(part, to);
        const done = before ?? { control: part, slide: false, own: part === KNOB };
        if (!before) steps.push(done);
        if (part === KNOB) done.stood = standsAsBuilt(k, KNOB);
      }
    };
    const leave = () => leaveSteps(steps, (part) => standsAsBuilt(k, part));

    row8();
    const raised = boom().up;
    expect(raised - built).toBeGreaterThan(12);
    let slewed = motor(-3.6); // in all, by the row's motor
    expect(slewed).toBeCloseTo(-3.6, 3);
    leave();
    // Row 1 in between, which does not work the knob: nothing is raised again.
    work(LEVER, 0);
    const before = standsAsBuilt(k, KNOB);
    row8();
    expect(standsAsBuilt(k, KNOB)).toBeCloseTo(before, 6);

    // Row 3 leaves the boom at its lowest, half way, and higher than row 8 had raised it.
    for (const down of [60, 3, -6]) {
      leave();
      work(LEVER, 10);
      const went = motor(down);
      if (down === 60) expect(boom().up).toBeLessThan(built);
      else expect(went).toBeCloseTo(down, 3);
      row8();
      expect(Math.abs(boom().up - raised)).toBeLessThan(2.5);
      // The knob then slews the boom freely, 5 radians each way, and is left 1 radian on from where it began.
      const head = boom().head;
      expect(motor(-5)).toBeCloseTo(-5, 3);
      expect(motor(10)).toBeCloseTo(10, 3);
      expect(Math.abs(boom().head - head)).toBeGreaterThan(20);
      expect(steps.find((s) => s.control === KNOB)!.on).toBeCloseTo(slewed, 2);
      slewed += 5 + motor(-4);
    }
  }, 120_000);

  it('says under the row left that its own step stays, and under no other', () => {
    const said: unknown[] = [];
    const step = (control: number, own: boolean): StepDone => ({ control, slide: false, own, tell: (...words) => said.push([control, ...words]) });
    leaveSteps([step(LEVER, false), step(KNOB, true)], () => 0);
    expect(said).toEqual([[KNOB, 'What it moved stays as it is: Reset puts the model back', true]]);
  });
});
