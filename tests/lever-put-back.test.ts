import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { firstStepsViewer, rowOf } from '../scripts/first-steps-viewer.ts';
import { isBack, shiftOrTurnFirstSteps, stepOffset } from '../src/first-steps.ts';
import { runSteps } from '../src/pieces.ts';

// The 956's gear lever (p555) slides its shaft 20 LDU before its row plays, and goes back before the next row does.
// Once the row had played, it stood a few thousandths of an LDU from its place: every other row then said that it
// "cannot go back to its place from here" and did not start (gate 759's card test).
describe('a gear lever put back for the next row', () => {
  it.skipIf(!existsSync('ldraw/parts'))('counts as back once its row has played (the 956)', async () => {
    const [LEVER, WHEEL] = [555, 450];
    const k: any = await firstStepsViewer(rowOf('956-1', 4));
    runSteps(shiftOrTurnFirstSteps(k, LEVER, 20, null, 0.035));
    expect(stepOffset(k, LEVER)).toBeCloseTo(20, 6);
    expect(isBack(k, LEVER)).toBe(false);
    const { kin } = k;
    const body = kin.whole(k.mech.bodyOf[WHEEL]);
    const { joint } = kin.parentLink(body);
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    for (let i = 0; i < 10; i++) expect(kin.turnJoint(joint, 0.1)).toBeCloseTo(0.1, 6);
    kin.letGoAfterDrag();
    runSteps(shiftOrTurnFirstSteps(k, LEVER, 0, null, 0.035));
    expect(isBack(k, LEVER)).toBe(true);
  }, 60_000);
});
