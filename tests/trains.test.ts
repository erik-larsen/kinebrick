// The train check (scripts/train-checks.ts) on Kinebrick's test layout: the 4563's train on an
// oval with a switch and a crossing added (made by scripts/train-layouts.ts).

import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkTrainSet } from '../scripts/train-checks.ts';

describe('trains on track', () => {
  // It reads the LDraw parts library, which GitHub's checkout doesn't have: skipped there.
  it.skipIf(!existsSync('ldraw/LDConfig.ldr'))('runs the test layout\'s train a full lap through a switch and a crossing, and the switch, flipped, sends it onto its branch', async () => {
    const set = JSON.parse(readFileSync('data/trains/test-1.json', 'utf-8'));
    // (The coupling again runs a second lap: tests/couple.test.ts has one, in a worker of its own.)
    const functions = set.curated.functions.filter((f: { kind?: string }) => !['couple', 'meet'].includes(f.kind ?? ''));
    const found = await checkTrainSet({ ...set, curated: { ...set.curated, functions } });
    // (The track, the run, the long drag of a car, the switch: see longDrag in train-checks.ts; and
    // the uncoupling, gap 9 of decision 451.)
    expect(found.functions.map((f) => f.result)).toEqual(['works', 'works', 'works', 'works', 'works']);
    const run = found.functions[1];
    // A lap of 16 curves, 10 straights, a switch and a crossing, in LDU.
    expect(run.travelled).toBeGreaterThan(8200);
    expect(run.offTrack).toBeLessThan(1);
    expect(run.rolled).toBeCloseTo(20, 0); // the wheel of the car with the motor, which runs it
    // Its own time limit, with room: alone the lap takes 78 s on the PC that runs the tests, 134 to 162 s with the
    // whole suite or a full check beside it, and on the slowest test runner, an iMac, 372 s with the whole suite.
  }, 450_000);
});
