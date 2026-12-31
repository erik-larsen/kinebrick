import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { firstStepsViewer, rowOf } from '../scripts/first-steps-viewer.ts';
import { judgedByHand } from '../scripts/drags/by-hand.ts';
import { type StepWent, stoppedShort, workFirst } from '../src/first-steps.ts';
import { runSteps } from '../src/pieces.ts';

// How far a row's first steps go of what its set's list asks, and which of them stopped short (25 December
// 2026). Only the parts near the steps' parts and the controls are read. Needs the OMR files and the library in ldraw/.
const missing = (set: string, number: number) => !existsSync('ldraw/parts') || !existsSync(rowOf(set, number).file);
const stepsOf = async (set: string, number: number, near: number, by?: number) => {
  const row = rowOf(set, number);
  const k = await firstStepsViewer(by === undefined ? row : { ...row, steps: row.steps.map((step, i) => (i ? step : { ...step, by })) }, near);
  const went: StepWent[] = [];
  runSteps(k.run(true, (_, step) => went.push(step as StepWent)));
  return { k, went };
};

describe("a row's first step that stops short of its figure", () => {
  // The booklet's page 438: the axle p2956 is pulled right out of the bumper, through four holes. Stopped at the
  // first one's end, 40 LDU out, it stood in the way of the grille p2650, which went 0.49 of its 1.2 radians.
  it.skipIf(missing('42114-1', 7))("the 42114's axle slides on through each hole's end, and its grille then tips all the way", async () => {
    const { went } = await stepsOf('42114-1', 7, 150);
    expect(went.map((step) => step.asked)).toEqual([80, 1.2]);
    for (const step of went) expect(step.went).toBeCloseTo(step.asked, 6);
    expect(went.map(stoppedShort)).toEqual([false, false]);
  }, 60_000);

  // Decision 264: a lever that stops at its catch once the catch's ring has shifted did what it is for. Asked here for
  // more than its catch gives, -0.6, as its list had it until 31 December 2026; the list now asks for what it gives.
  it.skipIf(missing('42082-1', 4))("the 42082's lever is not short: its catch has shifted its ring", async () => {
    const { k, went } = await stepsOf('42082-1', 4, 200, -0.6);
    const lever = k.steps[0];
    expect(went[0].went).toBeLessThan(0.9 * went[0].asked);
    expect(went[0].met).not.toBeNull();
    expect(went[0].shifted.map((ring) => k.kept[ring])).toEqual([2495]);
    expect(stoppedShort(went[0])).toBe(false);
    // Nor when the next row sets the same lever, which now stands there.
    expect(stoppedShort(workFirst(k, lever.part, lever.by, null))).toBe(false);
  }, 60_000);

  it.skipIf(missing('42082-1', 4))("the 42082's lever, asked for what its list says, goes all of it and shifts the same ring", async () => {
    const { k, went } = await stepsOf('42082-1', 4, 200);
    expect(went[0].went).toBeCloseTo(went[0].asked, 6);
    expect(went[0].met).toBeNull();
    // The ring where the lever pushed against its end took it: a step names its ring only where it went short.
    expect(k.setup.slideOf(k.kept.indexOf(2495))?.position).toBeCloseTo(10, 6);
  }, 60_000);

  it('is one that went under 0.9 of its figure with no ring shifted', () => {
    const step = { asked: 40, met: null, shifted: [] };
    expect([35, 36, 40].map((went) => stoppedShort({ ...step, went }))).toEqual([true, false, false]);
    expect(stoppedShort({ ...step, went: 20, shifted: [7] })).toBe(false);
  });

  it('keeps its function not shown, whatever a hand then moves', () => {
    const line = { verdict: 'not shown', A: [{ control: 'p1', went: 0, stops: [] }], B: [{ control: 'p1', seen: true, moved: ['p2'], controlWent: [5, 0] }] };
    const fn = { control: 'p1', moves: ['p2'] };
    expect(judgedByHand(fn, line, undefined as any).verdict).toBe('shown');
    expect(judgedByHand(fn, { ...line, firstShort: true }, undefined as any).verdict).toBe('not shown');
  });
});
