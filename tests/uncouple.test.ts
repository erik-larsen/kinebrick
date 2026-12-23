// The uncoupling (gap 9 of decision 451, its first step; see uncouple in scripts/train-checks.ts):
// a coupling opened, and the train run away from the cars beyond it, which stand.

import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkTrainSet } from '../scripts/train-checks.ts';

describe('a train uncoupled', () => {
  const record = 'data/trains/4563-1.json';
  const set = existsSync(record) ? JSON.parse(readFileSync(record, 'utf-8')) : null;
  // It reads the LDraw parts library, which GitHub's checkout doesn't have: skipped there.
  it.skipIf(!set || !existsSync('ldraw/LDConfig.ldr'))('the 4563: its locomotive runs 640 LDU away from its wagons, which stand still', async () => {
    const opened = set.curated.functions.find((f: { kind?: string }) => f.kind === 'uncouple');
    expect(opened.coupling).toBe('p167 2959c01 to p273 2959c01');
    // (And a magnet and a wheel, which no coupling joins: no uncoupling there.)
    const none = { ...opened, coupling: 'p167 2959c01 to p74 57877c01' };
    const found = await checkTrainSet({ ...set, curated: { ...set.curated, functions: [opened, none] } });
    const [run, wrong] = found.functions;
    expect(run.result).toBe('works');
    expect(run.travelled).toBeGreaterThanOrEqual(640);
    expect(run.stood).toBeLessThan(1);
    expect(run.placeOff).toBeLessThan(2);
    expect(wrong.result).toBe('no');
  }, 120_000);
});
