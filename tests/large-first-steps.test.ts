import { existsSync, readdirSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { firstStepsViewer } from '../scripts/first-steps-viewer.ts';
import { shiftOrTurnFirstSteps } from '../src/first-steps.ts';
import { runSteps, turnFar, turnInPieces } from '../src/pieces.ts';

// A first step of a control geared far down goes in large steps (see turnFar): the 42082's legs, which one
// shaft (p823) raises by 106 radians.
const file = existsSync('omr') ? readdirSync('omr').find((f) => f.startsWith('42082-1 ')) : undefined;
const ready = !!file && existsSync('ldraw/parts');
const [PART, BY] = [823, -4];

describe('a long first step of a control geared far down', () => {
  it.skipIf(!ready)('ends alike in the check, the sweep and the page, and where steps of 2 degrees end', async () => {
    const k: any = await firstStepsViewer({ file: 'omr/' + file, steps: [], controls: [PART] });
    const { kin, mech } = k;
    const body = kin.whole(mech.bodyOf[PART]);
    const { joint } = kin.parentLink(body);
    const start = kin.snapshot();
    let tests = 0;
    const allowed = () => (tests++, k.setup.blockedBy() === null);
    // Turned as the check turns it (check-functions.ts), or as `how` does.
    const places = (how: () => void) => {
      kin.restore(start);
      tests = 0;
      how();
      return k.matrices().map((m: any) => new Vector3().setFromMatrixPosition(m)) as Vector3[];
    };
    const held = (steps: () => Generator<void, number>) => () => {
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      runSteps(steps());
      kin.letGoAfterDrag();
    };
    const furthest = (a: Vector3[], b: Vector3[]) => Math.max(...a.map((p, i) => p.distanceTo(b[i])));
    const check = places(held(() => turnFar(kin, joint, BY, allowed, Infinity, k.matrices)));
    const large = tests;
    const small = places(held(() => turnInPieces(kin, joint, BY, allowed, Infinity)));
    expect(large).toBeLessThan(tests / 5);
    expect(furthest(check, small)).toBeLessThan(0.01);
    const turned = (slice: number) => () => void runSteps(shiftOrTurnFirstSteps(k, PART, BY, null, slice));
    expect(furthest(check, places(turned(Infinity)))).toBeLessThan(1e-9); // the sweep
    expect(furthest(check, places(turned(0.035)))).toBeLessThan(1e-9); // the page
  }, 300_000);
});
